<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\ControlResource;
use App\Models\Activity;
use App\Models\Control;
use App\Models\ProcessPhoto;
use App\Services\PhotoUploadService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class ControlController extends Controller
{
    public function updateStatus(Request $request, Control $control): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $validated = $request->validate([
            'status' => ['required', 'string', 'in:-,Not Started,In Progress,In Progress SC,Done,Problem'],
            'notes' => ['nullable', 'string'],
        ]);

        $status = $validated['status'];
        $notes = $validated['notes'] ?? '';

        $control->update([
            'status' => $status,
            'notes' => $notes,
            'in_progress_at' => in_array($status, ['In Progress', 'In Progress SC']) ? ($control->in_progress_at ?? Carbon::now()) : $control->in_progress_at,
        ]);

        $item = $control->item;
        $joId = $item->category->jo_id;

        Activity::create([
            'jo_id' => $joId,
            'message' => "Item \"{$item->description}\" [{$control->process}] status changed to {$status}" . ($notes ? ": {$notes}" : '.'),
        ]);

        return response()->json([
            'data' => new ControlResource($control->load(['poTracking', 'photos'])),
            'message' => 'Control status updated successfully.',
        ]);
    }

    public function updateTargetDate(Request $request, Control $control): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $validated = $request->validate([
            'targetDate' => ['required', 'date'],
        ]);

        $control->update([
            'target_date' => $validated['targetDate'],
        ]);

        return response()->json([
            'data' => new ControlResource($control->load(['poTracking', 'photos'])),
            'message' => 'Target date updated successfully.',
        ]);
    }

    public function updatePoTracking(Request $request, Control $control): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $validated = $request->validate([
            'status' => ['nullable', 'string', 'in:-,Not Started,In Progress,In Progress SC,Done,Problem'],
            'problemNotes' => ['nullable', 'string'],
            'supplier' => ['nullable', 'string', 'max:255'],
            'poNo' => ['nullable', 'string', 'max:255'],
            'poDate' => ['nullable', 'date'],
            'targetArrival' => ['nullable', 'date'],
            'notes' => ['nullable', 'string'],
            'qty' => ['nullable', 'integer', 'min:1'],
        ]);

        DB::transaction(function () use ($validated, $control) {
            $item = $control->item;

            // A detail edit sends no status; a status change may carry an empty date.
            $status = $validated['status'] ?? null;
            $arrival = $item->controls()->where('process', 'Arrival')->first();
            $previousDate = $control->poTracking?->target_arrival ?? $arrival?->target_date;

            if ($status === 'Done') {
                $control->update(['status' => 'Done', 'notes' => '']);
                $arrival?->update(['status' => 'Done', 'notes' => '']);
            } elseif ($status === 'Problem') {
                ($arrival ?? $control)->update([
                    'status' => 'Problem',
                    'notes' => $validated['problemNotes'] ?? $control->notes,
                ]);
            } elseif ($status === 'In Progress') {
                // Also reopens a finished row (restore from history).
                $control->update([
                    'status' => 'In Progress',
                    'notes' => '',
                    'in_progress_at' => $control->in_progress_at ?? Carbon::now(),
                ]);
                if ($arrival && in_array($arrival->status, ['Done', 'Problem'], true)) {
                    $arrival->update(['status' => 'In Progress', 'notes' => '']);
                }
            }

            // Sync targetArrival to the Arrival control and item. Only an edit (no status) may clear it.
            if (array_key_exists('targetArrival', $validated)
                && ($validated['targetArrival'] !== null || $status === null)) {
                $date = $validated['targetArrival'];
                $arrival?->update(['target_date' => $date]);
                $item->update(['arrival_target_date' => $date]);

                // The PO step's own date moves along only if it was a copy of the arrival date.
                if ($previousDate && $control->target_date?->isSameDay($previousDate)) {
                    $control->update(['target_date' => $date]);
                }
            }

            $existing = $control->poTracking;
            $control->poTracking()->updateOrCreate(
                ['control_id' => $control->id],
                [
                    'supplier' => array_key_exists('supplier', $validated) ? $validated['supplier'] : $existing?->supplier,
                    'po_no' => array_key_exists('poNo', $validated) ? $validated['poNo'] : $existing?->po_no,
                    'po_date' => array_key_exists('poDate', $validated) ? $validated['poDate'] : $existing?->po_date,
                    'target_arrival' => array_key_exists('targetArrival', $validated) ? $validated['targetArrival'] : $existing?->target_arrival,
                    'notes' => array_key_exists('notes', $validated)
                        ? $validated['notes']
                        : ($status === 'Problem' ? ($validated['problemNotes'] ?? $existing?->notes) : $existing?->notes),
                ]
            );

            if (isset($validated['qty'])) {
                $item->update(['qty' => $validated['qty']]);
            }

            $joId = $item->category->jo_id;
            $statusText = $status ? " Status: {$status}." : '';
            Activity::create([
                'jo_id' => $joId,
                'message' => "PO Tracking updated for \"{$item->description}\" [{$control->process}].{$statusText}",
            ]);
        });

        return response()->json([
            'data' => new ControlResource($control->fresh(['poTracking', 'photos'])),
            'message' => 'PO tracking updated successfully.',
        ]);
    }

    public function uploadPhoto(Request $request, Control $control, PhotoUploadService $photoUploadService): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $request->validate([
            'photo' => ['required', 'file', 'max:15360'], // 15MB max
        ]);

        try {
            $uploaded = $photoUploadService->uploadPhoto($request->file('photo'), 'process-photos');

            $photo = $control->photos()->create([
                'name' => $uploaded['original_name'] ?: $uploaded['name'],
                'path' => $uploaded['path'],
                'added_at' => Carbon::now(),
            ]);

            $item = $control->item;
            $joId = $item?->category?->jo_id;
            if ($joId) {
                Activity::create([
                    'jo_id' => $joId,
                    'message' => "Photo \"{$photo->name}\" added to \"{$item->description}\" [{$control->process}].",
                ]);
            }

            $rawUrl = Storage::disk('public')->url($photo->path);
            $url = preg_match('#(/storage/.*)$#', $rawUrl, $matches) ? $matches[1] : $rawUrl;

            return response()->json([
                'data' => [
                    'id' => $photo->id,
                    'name' => $photo->name,
                    'previewUrl' => $url,
                    'addedAt' => $photo->added_at->toISOString(),
                ],
                'message' => 'Foto bukti proses berhasil diupload.',
            ], 201);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Gagal mengupload foto bukti: ' . $e->getMessage()], 500);
        }
    }

    public function deletePhoto(Request $request, ProcessPhoto $photo): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        if ($photo->path && Storage::disk('public')->exists($photo->path)) {
            Storage::disk('public')->delete($photo->path);
        }

        $photo->delete();

        return response()->json([
            'message' => 'Foto bukti proses berhasil dihapus.',
        ]);
    }
}
