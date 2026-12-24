<?php

namespace App\Policies;

use App\Models\JO;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class JOPolicy
{
    public function viewAny(User $user): bool
    {
        return true;
    }

    /** Customers only see their own projects; a 404 keeps other customers' projects unlisted. */
    public function view(User $user, JO $jo): Response
    {
        return $user->canSeeProject($jo->project) ? Response::allow() : Response::denyAsNotFound();
    }

    public function create(User $user): bool
    {
        return $user->isController();
    }

    public function update(User $user, JO $jo): bool
    {
        return $user->isController();
    }

    public function delete(User $user, JO $jo): bool
    {
        return $user->isController();
    }
}
