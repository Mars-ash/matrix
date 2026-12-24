<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Internal data (trackers, suppliers) is for MATRIX staff, never for customer accounts. */
class EnsureStaffRole
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (!$user || !$user->isStaff()) {
            return response()->json([
                'message' => 'Forbidden. This data is only available to MATRIX staff.',
            ], 403);
        }

        return $next($request);
    }
}
