<?php

namespace Tests\Feature;

use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Controllers create and manage customer accounts from the MATRIX UI. */
class CustomerAccountTest extends TestCase
{
    use RefreshDatabase;

    private string $controllerToken;
    private string $viewerToken;

    protected function setUp(): void
    {
        parent::setUp();

        $controller = User::create(['name' => 'Admin', 'email' => 'admin@test.com', 'password' => Hash::make('secret'), 'role' => 'controller']);
        $viewer = User::create(['name' => 'Viewer', 'email' => 'viewer@test.com', 'password' => Hash::make('secret'), 'role' => 'viewer']);
        $this->controllerToken = $controller->createToken('t')->plainTextToken;
        $this->viewerToken = $viewer->createToken('t')->plainTextToken;
    }

    private function asController()
    {
        return $this->withHeader('Authorization', 'Bearer ' . $this->controllerToken);
    }

    private function createAccount(array $overrides = [])
    {
        return $this->asController()->postJson('/api/customer-accounts', $overrides + [
            'name' => 'Budi Santoso',
            'username' => 'adm-budi',
            'customerName' => '  PT Astra Daihatsu Motor ',
            'password' => 'rahasia123',
        ]);
    }

    public function test_controller_creates_a_customer_account_that_can_log_in(): void
    {
        $this->createAccount()
            ->assertCreated()
            ->assertJsonPath('data.username', 'adm-budi')
            ->assertJsonPath('data.customerName', 'PT Astra Daihatsu Motor')
            ->assertJsonPath('data.isActive', true)
            ->assertJsonMissingPath('data.password');

        $this->assertDatabaseHas('users', ['username' => 'adm-budi', 'role' => 'customer', 'email' => null]);

        $this->postJson('/api/auth/login', ['username' => 'adm-budi', 'password' => 'rahasia123'])
            ->assertOk()
            ->assertJsonPath('user.role', 'customer');
    }

    public function test_only_controllers_manage_customer_accounts(): void
    {
        $this->withHeader('Authorization', 'Bearer ' . $this->viewerToken)
            ->getJson('/api/customer-accounts')->assertForbidden();
        $this->withHeader('Authorization', 'Bearer ' . $this->viewerToken)
            ->postJson('/api/customer-accounts', ['name' => 'x'])->assertForbidden();
        $this->flushHeaders()->getJson('/api/customer-accounts')->assertUnauthorized();
    }

    public function test_account_input_is_validated(): void
    {
        $this->createAccount()->assertCreated();

        $this->createAccount(['username' => 'adm-budi'])->assertStatus(422)->assertJsonValidationErrors('username');
        $this->createAccount(['username' => 'ada spasi'])->assertStatus(422)->assertJsonValidationErrors('username');
        $this->createAccount(['username' => 'baru', 'password' => 'pendek'])->assertStatus(422)->assertJsonValidationErrors('password');
        $this->createAccount(['username' => 'baru', 'customerName' => ''])->assertStatus(422)->assertJsonValidationErrors('customerName');
        $this->createAccount(['username' => 'baru', 'email' => 'bukan-email'])->assertStatus(422)->assertJsonValidationErrors('email');
    }

    public function test_list_shows_customer_accounts_with_their_project_count(): void
    {
        Project::create(['name' => 'HB24', 'customer' => 'PT Astra Daihatsu Motor']);
        Project::create(['name' => 'D74A', 'customer' => 'pt astra daihatsu motor']);
        Project::create(['name' => 'Tanpa JO', 'customer' => 'PT Astra Daihatsu Motor', 'is_system' => true]);
        Project::create(['name' => 'K2SA', 'customer' => 'PT Toyota Boshoku Indonesia']);
        $this->createAccount()->assertCreated();
        $this->createAccount(['username' => 'salah-ketik', 'customerName' => 'PT Astra Daihatsu'])->assertCreated();

        $accounts = $this->asController()->getJson('/api/customer-accounts')->assertOk()->json('data');

        $this->assertCount(2, $accounts, 'only customer accounts are listed');
        $counts = array_column($accounts, 'projectCount', 'username');
        $this->assertSame(['adm-budi' => 2, 'salah-ketik' => 0], $counts);
    }

    public function test_deactivating_logs_the_customer_out_and_blocks_login(): void
    {
        $id = $this->createAccount()->json('data.id');
        $token = User::findOrFail($id)->createToken('t')->plainTextToken;

        $this->asController()->patchJson("/api/customer-accounts/{$id}", ['isActive' => false])
            ->assertOk()
            ->assertJsonPath('data.isActive', false);

        $this->assertSame(0, User::findOrFail($id)->tokens()->count());
        $this->withHeader('Authorization', 'Bearer ' . $token)->getJson('/api/projects')->assertUnauthorized();
        $this->postJson('/api/auth/login', ['username' => 'adm-budi', 'password' => 'rahasia123'])->assertStatus(422);

        $this->asController()->patchJson("/api/customer-accounts/{$id}", ['isActive' => true])->assertOk();
        $this->postJson('/api/auth/login', ['username' => 'adm-budi', 'password' => 'rahasia123'])->assertOk();
    }

    public function test_controller_edits_name_and_customer(): void
    {
        $id = $this->createAccount()->json('data.id');

        $this->asController()->patchJson("/api/customer-accounts/{$id}", [
            'name' => 'Budi S.',
            'customerName' => 'PT Toyota Boshoku Indonesia',
        ])->assertOk()
            ->assertJsonPath('data.name', 'Budi S.')
            ->assertJsonPath('data.customerName', 'PT Toyota Boshoku Indonesia');
    }

    public function test_reset_password_replaces_the_old_one_and_ends_sessions(): void
    {
        $id = $this->createAccount()->json('data.id');
        User::findOrFail($id)->createToken('t');

        $this->asController()->putJson("/api/customer-accounts/{$id}/password", ['password' => 'barubaru99'])->assertOk();

        $this->assertSame(0, User::findOrFail($id)->tokens()->count());
        $this->postJson('/api/auth/login', ['username' => 'adm-budi', 'password' => 'rahasia123'])->assertStatus(422);
        $this->postJson('/api/auth/login', ['username' => 'adm-budi', 'password' => 'barubaru99'])->assertOk();
    }

    public function test_staff_accounts_cannot_be_changed_through_customer_endpoints(): void
    {
        $viewerId = User::where('role', 'viewer')->value('id');

        $this->asController()->patchJson("/api/customer-accounts/{$viewerId}", ['isActive' => false])->assertNotFound();
        $this->asController()->putJson("/api/customer-accounts/{$viewerId}/password", ['password' => 'barubaru99'])->assertNotFound();
    }
}
