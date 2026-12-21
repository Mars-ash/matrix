<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

#[Fillable(['name', 'username', 'email', 'password', 'role', 'customer_name', 'is_active'])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    protected $fillable = [
        'name',
        'username',
        'email',
        'password',
        'role',
        'customer_name',
        'is_active',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
        ];
    }

    public function isController(): bool
    {
        return $this->role === 'controller';
    }

    public function isViewer(): bool
    {
        return $this->role === 'viewer';
    }

    /** A customer account: read-only, limited to its own projects (see canSeeProject). */
    public function isCustomer(): bool
    {
        return $this->role === 'customer';
    }

    /** Internal staff (controller or viewer) may see every project and the trackers. */
    public function isStaff(): bool
    {
        return $this->isController() || $this->isViewer();
    }

    public function canSeeProject(Project $project): bool
    {
        if (!$this->isCustomer()) {
            return true;
        }

        $customer = self::normalizeCustomerName($this->customer_name);

        return $customer !== ''
            && !$project->is_system
            && self::normalizeCustomerName($project->customer) === $customer;
    }

    /** Customer names are typed by people: compare them trimmed and case-insensitively. */
    public static function normalizeCustomerName(?string $name): string
    {
        return mb_strtolower(trim((string) $name));
    }
}
