<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class CustomerAccountResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'username' => $this->username,
            'email' => $this->email,
            'customerName' => $this->customer_name,
            'isActive' => (bool) $this->is_active,
            // How many projects this account can see; 0 usually means the customer name does not match any project.
            'projectCount' => (int) ($this->project_count ?? 0),
            'createdAt' => $this->created_at?->toISOString(),
        ];
    }
}
