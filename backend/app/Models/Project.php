<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Project extends Model
{
    use HasFactory, HasUuids;

    protected $fillable = [
        'id',
        'name',
        'customer',
        'company',
        'is_system',
    ];

    protected function casts(): array
    {
        return [
            'is_system' => 'boolean',
        ];
    }

    /**
     * Projects the user may see: everything for staff; for a customer only its own,
     * matched the same way as User::canSeeProject().
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if (!$user->isCustomer()) {
            return $query;
        }

        $customer = User::normalizeCustomerName($user->customer_name);
        if ($customer === '') {
            return $query->whereRaw('1 = 0');
        }

        return $query
            ->where('is_system', false)
            ->whereRaw('LOWER(TRIM(customer)) = ?', [$customer]);
    }

    public function jos(): HasMany
    {
        return $this->hasMany(JO::class)->orderBy('jo_number', 'asc');
    }
}
