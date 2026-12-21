<?php

namespace App\Policies;

use App\Models\Project;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class ProjectPolicy
{
    public function viewAny(User $user): bool
    {
        return true;
    }

    /** Customers only see their own projects; a 404 keeps other customers' projects unlisted. */
    public function view(User $user, Project $project): Response
    {
        return $user->canSeeProject($project) ? Response::allow() : Response::denyAsNotFound();
    }

    public function create(User $user): bool
    {
        return $user->isController();
    }

    public function update(User $user, Project $project): bool
    {
        return $user->isController();
    }

    public function delete(User $user, Project $project): bool
    {
        return $user->isController();
    }
}
