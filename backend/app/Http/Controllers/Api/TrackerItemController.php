<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\CategoryResource;
use App\Http\Resources\ItemResource;
use App\Http\Resources\JOResource;
use App\Http\Resources\ProjectResource;
use App\Models\Activity;
use App\Models\Category;
use App\Models\Item;
use App\Models\PoTracking;
use App\Services\TrackerItemService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class TrackerItemController extends Controller
{
    public function store(Request $request, TrackerItemService $service): JsonResponse
    {
        $validated = $request->validate([
            'tracker'         => ['required', 'in:po,subcont'],
            'categoryId'      => ['nullable', 'uuid', 'exists:categories,id'],
            'kind'            => ['nullable', 'in:Part,Component'],
            'id'              => ['nullable', 'uuid'],
            'no'              => ['nullable', 'string', 'max:50'],
            'description'     => ['required', 'string', 'max:255'],
            'dimension'       => ['nullable', 'string', 'max:100'],
            'material'        => ['nullable', 'string', 'max:100'],
            'qty'             => ['nullable', 'integer', 'min:1'],
            'hrc'             => ['nullable', 'string', 'max:50'],
            'targetArrival'   => ['nullable', 'date'],
            'subcontNotes'    => ['nullable', 'string'],
        ]);

        return DB::transaction(function () use ($validated, $service) {
            $tracker = $validated['tracker'];
            $categoryId = $validated['categoryId'] ?? null;
            $kind = $tracker === 'subcont' ? 'Part' : ($validated['kind'] ?? 'Part');

            $category = $categoryId
                ? Category::findOrFail($categoryId)
                : $service->unassignedCategory($kind);

            $item = $service->createItem($category, $validated);

            if ($tracker === 'po' && !empty($validated['targetArrival'])) {
                $primaryProcess = $category->kind === 'Part' ? 'Material' : 'PO';
                $primary = $item->controls()->where('process', $primaryProcess)->first();
                $arrival = $item->controls()->where('process', 'Arrival')->first();

                if ($primary) {
                    $primary->update(['target_date' => $validated['targetArrival']]);
                    PoTracking::create([
                        'control_id' => $primary->id,
                        'target_arrival' => $validated['targetArrival'],
                    ]);
                }
                if ($arrival) {
                    $arrival->update(['target_date' => $validated['targetArrival']]);
                }
            } elseif ($tracker === 'subcont') {
                $item->update([
                    'is_subcont' => true,
                    'subcont_status' => 'In Progress',
                    'subcont_dispatch_date' => now(),
                    'subcont_notes' => $validated['subcontNotes'] ?? null,
                    'arrival_target_date' => $validated['targetArrival'] ?? null,
                ]);
            }

            Activity::create([
                'jo_id' => $category->jo_id,
                'message' => "Item \"{$item->description}\" added via " . ($tracker === 'po' ? 'PO Tracker.' : 'Subcont Tracker.'),
            ]);

            $item->load(['controls.poTracking', 'controls.photos']);
            $jo = $category->jo;
            $project = $jo->project;

            return response()->json([
                'data' => [
                    'project' => new ProjectResource($project),
                    'jo' => new JOResource($jo),
                    'category' => new CategoryResource($category),
                    'item' => new ItemResource($item),
                ],
                'message' => 'Item added to tracker.',
            ], 201);
        });
    }

    public function storePoBatch(Request $request, TrackerItemService $service): JsonResponse
    {
        $validated = $request->validate([
            'categoryId'          => ['nullable', 'uuid', 'exists:categories,id'],
            'kind'                => ['nullable', 'in:Part,Component'],
            'poNo'                => ['nullable', 'string', 'max:100'],
            'supplier'            => ['nullable', 'string', 'max:150'],
            'poDate'              => ['nullable', 'date'],
            'targetArrival'       => ['nullable', 'date'],
            'items'               => ['required', 'array', 'min:1'],
            'items.*.id'          => ['nullable', 'uuid'],
            'items.*.no'          => ['nullable', 'string', 'max:50'],
            'items.*.poNo'        => ['nullable', 'string', 'max:100'],
            'items.*.description' => ['nullable', 'string', 'max:255'],
            'items.*.dimension'   => ['nullable', 'string', 'max:100'],
            'items.*.material'    => ['nullable', 'string', 'max:100'],
            'items.*.qty'         => ['nullable', 'integer', 'min:1'],
            'items.*.hrc'         => ['nullable', 'string', 'max:50'],
        ]);

        return DB::transaction(function () use ($validated, $service) {
            $categoryId = $validated['categoryId'] ?? null;
            $kind = $validated['kind'] ?? 'Part';

            $category = $categoryId
                ? Category::findOrFail($categoryId)
                : $service->unassignedCategory($kind);

            $createdItems = [];
            $maxOrder = $category->items()->max('sort_order') ?? 0;

            foreach ($validated['items'] as $idx => $itemData) {
                $item = $service->createItem($category, [
                    'id'          => $itemData['id'] ?? null,
                    'no'          => $itemData['no'] ?? (string) ($maxOrder + $idx + 1),
                    'description' => !empty(trim($itemData['description'] ?? '')) ? trim($itemData['description']) : '-',
                    'dimension'   => $itemData['dimension'] ?? '',
                    'material'    => $itemData['material'] ?? '',
                    'qty'         => $itemData['qty'] ?? 1,
                    'hrc'         => $itemData['hrc'] ?? '',
                ]);

                $primaryProcess = $category->kind === 'Part' ? 'Material' : 'PO';
                $primary = $item->controls()->where('process', $primaryProcess)->first();
                $arrival = $item->controls()->where('process', 'Arrival')->first();

                $rowPoNo = !empty($itemData['poNo']) ? $itemData['poNo'] : ($validated['poNo'] ?? null);

                $poTrackingData = [];
                if (!empty($rowPoNo)) {
                    $poTrackingData['po_no'] = $rowPoNo;
                }
                if (!empty($validated['supplier'])) {
                    $poTrackingData['supplier'] = $validated['supplier'];
                }
                if (!empty($validated['poDate'])) {
                    $poTrackingData['po_date'] = $validated['poDate'];
                }
                if (!empty($validated['targetArrival'])) {
                    $poTrackingData['target_arrival'] = $validated['targetArrival'];
                }

                if ($primary) {
                    if (!empty($validated['targetArrival'])) {
                        $primary->update(['target_date' => $validated['targetArrival']]);
                    }
                    if (!empty($poTrackingData)) {
                        $poTrackingData['control_id'] = $primary->id;
                        PoTracking::create($poTrackingData);
                    }
                }

                if ($arrival && !empty($validated['targetArrival'])) {
                    $arrival->update(['target_date' => $validated['targetArrival']]);
                }

                $createdItems[] = $item;
            }

            $count = count($createdItems);
            $poInfo = !empty($validated['poNo']) ? " under PO {$validated['poNo']}" : "";
            Activity::create([
                'jo_id' => $category->jo_id,
                'message' => "{$count} item(s) added via PO Tracker{$poInfo}.",
            ]);

            $itemsCollection = Item::with(['controls.poTracking', 'controls.photos'])
                ->whereIn('id', collect($createdItems)->pluck('id'))
                ->orderBy('sort_order')
                ->get();

            $jo = $category->jo;
            $project = $jo->project;

            return response()->json([
                'data' => [
                    'project'  => new ProjectResource($project),
                    'jo'       => new JOResource($jo),
                    'category' => new CategoryResource($category),
                    'items'    => ItemResource::collection($itemsCollection),
                ],
                'message' => "{$count} item(s) added to PO tracker.",
            ], 201);
        });
    }
}
