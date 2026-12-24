<?php

namespace App\Policies;

use App\Models\TrialSession;
use App\Models\User;
use Illuminate\Auth\Access\Response;

class TrialPolicy
{
    public function viewAny(User $user): bool
    {
        return true;
    }

    /** Customers see a trial report of their own project, and only once it is published. */
    public function view(User $user, TrialSession $session): Response
    {
        $allowed = $user->canSeeProject($session->jo->project)
            && (!$user->isCustomer() || $session->published_snapshot !== null);

        return $allowed ? Response::allow() : Response::denyAsNotFound();
    }

    public function create(User $user): bool
    {
        return $user->isController();
    }

    public function update(User $user, TrialSession $session): bool
    {
        return $user->isController();
    }

    public function delete(User $user, TrialSession $session): bool
    {
        return $user->isController();
    }
}
