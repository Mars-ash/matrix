<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class TrialSessionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        if ($request->user()?->isCustomer()) {
            return $this->publishedOnly();
        }

        return [
            'id' => $this->id,
            'joId' => $this->jo_id,
            'name' => $this->name,
            'trialDate' => $this->trial_date?->format('Y-m-d') ?? '',
            'updateDate' => $this->update_date?->format('Y-m-d') ?? '',
            'customer' => $this->customer ?? '',
            'jobNo' => $this->job_no ?? '',
            'picName' => $this->pic_name ?? '',
            'approvedByName' => $this->approved_by_name ?? '',
            'findings' => $this->relationLoaded('findings')
                ? TrialFindingResource::collection($this->findings)
                : [],
            'publishedSnapshot' => $this->published_snapshot,
            'lastPublishedAt' => $this->last_published_at?->toISOString(),
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }

    /**
     * What a customer may see: the report as it was last published. Draft edits made
     * after publishing (header fields and findings) stay internal.
     *
     * @return array<string, mixed>
     */
    private function publishedOnly(): array
    {
        $snapshot = is_array($this->published_snapshot) ? $this->published_snapshot : [];

        return [
            'id' => $this->id,
            'joId' => $this->jo_id,
            'name' => $snapshot['name'] ?? $this->name,
            'trialDate' => $snapshot['trialDate'] ?? ($this->trial_date?->format('Y-m-d') ?? ''),
            'updateDate' => $snapshot['updateDate'] ?? ($this->update_date?->format('Y-m-d') ?? ''),
            'customer' => $snapshot['customer'] ?? ($this->customer ?? ''),
            'jobNo' => $snapshot['jobNo'] ?? ($this->job_no ?? ''),
            'picName' => $snapshot['picName'] ?? ($this->pic_name ?? ''),
            'approvedByName' => $snapshot['approvedByName'] ?? ($this->approved_by_name ?? ''),
            'findings' => [],
            'publishedSnapshot' => $this->published_snapshot,
            'lastPublishedAt' => $this->last_published_at?->toISOString(),
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->last_published_at?->toISOString() ?? $this->created_at?->toISOString(),
        ];
    }
}
