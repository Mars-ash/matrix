<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\ItemResource;
use App\Models\Activity;
use App\Models\Category;
use App\Models\Control;
use App\Models\Item;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ItemController extends Controller
{
    private const PART_PROCESSES = ['Material', 'Arrival', 'Machining', 'Hardening', 'Grinding', 'Wirecut', 'Assembly'];
    private const COMPONENT_PROCESSES = ['PO', 'Arrival'];

    private function initControlsForItem(Item $item, string $kind): void
    {
        $processes = $kind === 'Part' ? self::PART_PROCESSES : self::COMPONENT_PROCESSES;

        // Every process starts as Not Started; the admin sets the ones a part
        // does not go through to "-". Must match defaultControls() in the frontend.
        foreach ($processes as $proc) {
            Control::create([
                'item_id' => $item->id,
                'process' => $proc,
                'status' => 'Not Started',
                'notes' => '',
            ]);
        }
    }

    public function store(Request $request, Category $category): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $validated = $request->validate([
            'id' => ['nullable', 'uuid'],
            'no' => ['nullable', 'string', 'max:50'],
            'description' => ['required', 'string', 'max:255'],
            'dimension' => ['nullable', 'string', 'max:100'],
            'material' => ['nullable', 'string', 'max:100'],
            'qty' => ['nullable', 'integer', 'min:1'],
            'hrc' => ['nullable', 'string', 'max:50'],
        ]);

        $item = DB::transaction(function () use ($validated, $category) {
            $maxOrder = $category->items()->max('sort_order') ?? 0;

            $itemData = [
                'no' => $validated['no'] ?? '-',
                'description' => $validated['description'],
                'dimension' => $validated['dimension'] ?? '',
                'material' => $validated['material'] ?? '',
                'qty' => $validated['qty'] ?? 1,
                'hrc' => $validated['hrc'] ?? '',
                'sort_order' => $maxOrder + 1,
            ];
            if (!empty($validated['id'])) {
                $itemData['id'] = $validated['id'];
            }

            $item = $category->items()->create($itemData);

            $this->initControlsForItem($item, $category->kind);

            Activity::create([
                'jo_id' => $category->jo_id,
                'message' => "Item \"{$item->description}\" added to {$category->label}.",
            ]);

            return $item;
        });

        return response()->json([
            'data' => new ItemResource($item->load('controls.poTracking')),
            'message' => 'Item created successfully.',
        ], 201);
    }

    public function batchStore(Request $request, Category $category): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.id' => ['nullable', 'uuid'],
            'items.*.no' => ['nullable', 'string', 'max:50'],
            'items.*.description' => ['required', 'string', 'max:255'],
            'items.*.dimension' => ['nullable', 'string', 'max:100'],
            'items.*.material' => ['nullable', 'string', 'max:100'],
            'items.*.qty' => ['nullable', 'integer', 'min:1'],
            'items.*.hrc' => ['nullable', 'string', 'max:50'],
        ]);

        $createdItems = DB::transaction(function () use ($validated, $category) {
            $maxOrder = $category->items()->max('sort_order') ?? 0;
            $result = [];

            foreach ($validated['items'] as $idx => $itemData) {
                $itemAttributes = [
                    'no' => $itemData['no'] ?? (string) ($maxOrder + $idx + 1),
                    'description' => $itemData['description'],
                    'dimension' => $itemData['dimension'] ?? '',
                    'material' => $itemData['material'] ?? '',
                    'qty' => $itemData['qty'] ?? 1,
                    'hrc' => $itemData['hrc'] ?? '',
                    'sort_order' => $maxOrder + $idx + 1,
                ];
                if (!empty($itemData['id'])) {
                    $itemAttributes['id'] = $itemData['id'];
                }
                $item = $category->items()->create($itemAttributes);

                $this->initControlsForItem($item, $category->kind);
                $result[] = $item;
            }

            $count = count($result);
            Activity::create([
                'jo_id' => $category->jo_id,
                'message' => "Batch: {$count} items added to {$category->label}.",
            ]);

            return $result;
        });

        return response()->json([
            'data' => ItemResource::collection(
                Item::with('controls.poTracking')
                    ->whereIn('id', array_map(fn ($i) => $i->id, $createdItems))
                    ->orderBy('sort_order')
                    ->get()
            ),
            'message' => count($createdItems) . ' items added successfully.',
        ], 201);
    }

    public function updateSubcont(Request $request, Item $item): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $validated = $request->validate([
            'isSubcont' => ['required', 'boolean'],
            'subcontNotes' => ['nullable', 'string'],
            'subcontSupplier' => ['nullable', 'string', 'max:255'],
            'subcontStatus' => ['nullable', 'in:In Progress,Done,Problem'],
            'subcontProcess' => ['nullable', 'string', 'max:100'],
            'qty' => ['nullable', 'integer', 'min:1'],
            'arrivalTargetDate' => ['nullable', 'date'],
        ]);

        $item = DB::transaction(function () use ($validated, $item) {
            $isSubcont = $validated['isSubcont'];
            $now = Carbon::now();

            // Only fields present in the request are written: the tracker sends partial updates.
            // A field sent empty arrives as null and clears the column.
            $updateData = ['is_subcont' => $isSubcont];
            $optional = [
                'subcontNotes' => 'subcont_notes',
                'subcontSupplier' => 'subcont_supplier',
                'subcontProcess' => 'subcont_process',
                'arrivalTargetDate' => 'arrival_target_date',
            ];
            foreach ($optional as $input => $column) {
                if (array_key_exists($input, $validated)) {
                    $updateData[$column] = $validated[$input];
                }
            }

            if (isset($validated['qty'])) {
                $updateData['qty'] = $validated['qty'];
            }

            $status = null;
            if ($isSubcont) {
                $current = $item->is_subcont ? $item->subcont_status : null;
                $status = $validated['subcontStatus'] ?? $current ?? 'In Progress';
            }
            $updateData['subcont_status'] = $status;

            // Stamped when the item first becomes Done, cleared when it leaves Done.
            $updateData['subcont_done_at'] = $status === 'Done'
                ? ($item->subcont_status === 'Done' ? ($item->subcont_done_at ?? $now) : $now)
                : null;

            if ($isSubcont && !$item->subcont_dispatch_date) {
                $updateData['subcont_dispatch_date'] = $now;
            }

            $item->update($updateData);

            // Keep the process control in step, but only when status or process was sent:
            // editing a supplier or date must not move the control.
            if ($isSubcont && (isset($validated['subcontStatus']) || !empty($validated['subcontProcess']))) {
                // Entries that already lost their process still have the control marked SC.
                $ctrl = $item->subcont_process
                    ? $item->controls()->where('process', $item->subcont_process)->first()
                    : $item->controls()->where('status', 'In Progress SC')->first();
                if ($ctrl) {
                    $ctrlStatus = $status === 'Done' ? 'Done' : ($status === 'Problem' ? 'Problem' : 'In Progress SC');
                    $ctrl->update([
                        'status' => $ctrlStatus,
                        'notes' => $status === 'Problem' ? ($validated['subcontNotes'] ?? $ctrl->notes) : $ctrl->notes,
                        'in_progress_at' => $ctrlStatus === 'In Progress SC' ? ($ctrl->in_progress_at ?? $now) : $ctrl->in_progress_at,
                    ]);
                }
            }

            $joId = $item->category->jo_id;
            $supplier = $validated['subcontSupplier'] ?? null;
            $supplierName = $supplier ? " to {$supplier}" : '';
            Activity::create([
                'jo_id' => $joId,
                'message' => $isSubcont
                    ? "Item \"{$item->description}\" assigned to Subcont{$supplierName}."
                    : "Item \"{$item->description}\" removed from Subcont.",
            ]);

            return $item;
        });

        return response()->json([
            'data' => new ItemResource($item->load('controls.poTracking')),
            'message' => 'Subcont status updated successfully.',
        ]);
    }

    public function update(Request $request, Item $item): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $validated = $request->validate([
            'no' => ['nullable', 'string', 'max:50'],
            'description' => ['required', 'string', 'max:255'],
            'dimension' => ['nullable', 'string', 'max:100'],
            'material' => ['nullable', 'string', 'max:100'],
            'qty' => ['nullable', 'integer', 'min:1'],
            'hrc' => ['nullable', 'string', 'max:50'],
        ]);

        $item->update([
            'no' => $validated['no'] ?? $item->no,
            'description' => $validated['description'],
            'dimension' => $validated['dimension'] ?? '',
            'material' => $validated['material'] ?? '',
            'qty' => $validated['qty'] ?? 1,
            'hrc' => $validated['hrc'] ?? '',
        ]);

        Activity::create([
            'jo_id' => $item->category->jo_id,
            'message' => "Item \"{$item->description}\" updated.",
        ]);

        return response()->json([
            'data' => new ItemResource($item->load('controls.poTracking')),
            'message' => 'Item updated successfully.',
        ]);
    }

    public function destroy(Request $request, Item $item): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $joId = $item->category->jo_id;
        $desc = $item->description;

        DB::transaction(function () use ($item, $joId, $desc) {
            $item->delete();

            Activity::create([
                'jo_id' => $joId,
                'message' => "Item \"{$desc}\" deleted.",
            ]);
        });

        return response()->json([
            'message' => 'Item deleted successfully.',
        ]);
    }

    public function batchDestroy(Request $request): JsonResponse
    {
        if (!$request->user()?->isController()) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $validated = $request->validate([
            'itemIds' => ['required', 'array', 'min:1'],
            'itemIds.*' => ['required', 'uuid'],
        ]);

        $deletedCount = DB::transaction(function () use ($validated) {
            $items = Item::with('category')->whereIn('id', $validated['itemIds'])->get();
            if ($items->isEmpty()) {
                return 0;
            }

            $count = $items->count();
            $joIds = $items->pluck('category.jo_id')->unique()->filter();

            Item::whereIn('id', $items->pluck('id'))->delete();

            foreach ($joIds as $joId) {
                Activity::create([
                    'jo_id' => $joId,
                    'message' => "Batch: {$count} items deleted.",
                ]);
            }

            return $count;
        });

        return response()->json([
            'deletedCount' => $deletedCount,
            'message' => "{$deletedCount} items deleted successfully.",
        ]);
    }
}
