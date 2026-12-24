<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreCustomerAccountRequest;
use App\Http\Requests\UpdateCustomerAccountRequest;
use App\Http\Resources\CustomerAccountResource;
use App\Models\Project;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Hash;

/** Customer accounts, managed by controllers. Routes sit behind role.controller. */
class CustomerAccountController extends Controller
{
    public function index(): JsonResponse
    {
        $counts = $this->projectCountsByCustomer();
        $accounts = User::where('role', 'customer')->orderBy('name')->get()
            ->each(fn (User $user) => $this->attachProjectCount($user, $counts));

        return response()->json(['data' => CustomerAccountResource::collection($accounts)]);
    }

    public function store(StoreCustomerAccountRequest $request): JsonResponse
    {
        $user = User::create([
            'name' => $request->validated('name'),
            'username' => $request->validated('username'),
            'email' => $request->validated('email'),
            'customer_name' => $request->validated('customerName'),
            'password' => Hash::make($request->validated('password')),
            'role' => 'customer',
            'is_active' => true,
        ]);
        $this->attachProjectCount($user, $this->projectCountsByCustomer());

        return response()->json([
            'data' => new CustomerAccountResource($user),
            'message' => 'Akun customer dibuat.',
        ], 201);
    }

    public function update(UpdateCustomerAccountRequest $request, User $user): JsonResponse
    {
        abort_unless($user->isCustomer(), 404);

        $fields = [];
        foreach (['name' => 'name', 'email' => 'email', 'customerName' => 'customer_name'] as $input => $column) {
            if ($request->has($input)) {
                $fields[$column] = $request->validated($input);
            }
        }
        if ($request->has('isActive')) {
            $fields['is_active'] = $request->boolean('isActive');
        }

        $user->update($fields);

        // A switched-off account is logged out everywhere right away.
        if (!$user->is_active) {
            $user->tokens()->delete();
        }

        $this->attachProjectCount($user, $this->projectCountsByCustomer());

        return response()->json([
            'data' => new CustomerAccountResource($user),
            'message' => 'Akun customer diperbarui.',
        ]);
    }

    public function resetPassword(Request $request, User $user): JsonResponse
    {
        abort_unless($user->isCustomer(), 404);

        $validated = $request->validate(
            ['password' => ['required', 'string', 'min:8', 'max:255']],
            ['password.required' => 'Password wajib diisi.', 'password.min' => 'Password minimal 8 karakter.']
        );

        $user->update(['password' => Hash::make($validated['password'])]);
        // Whoever was logged in with the old password has to log in again.
        $user->tokens()->delete();

        return response()->json(['message' => 'Password direset.']);
    }

    /** @return Collection<string, int> visible project count per normalized customer name */
    private function projectCountsByCustomer(): Collection
    {
        return Project::where('is_system', false)
            ->selectRaw('LOWER(TRIM(customer)) as customer_key, COUNT(*) as total')
            ->groupByRaw('LOWER(TRIM(customer))')
            ->pluck('total', 'customer_key')
            ->map(fn ($total) => (int) $total);
    }

    private function attachProjectCount(User $user, Collection $counts): void
    {
        $user->setAttribute('project_count', $counts[User::normalizeCustomerName($user->customer_name)] ?? 0);
    }
}
