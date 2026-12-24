<?php

namespace Tests\Feature;

use App\Models\JO;
use App\Models\Project;
use App\Models\TrialSession;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/**
 * A customer account only sees projects whose customer matches its own, and never
 * internal data (trackers, suppliers, PO numbers, problem notes, activity log, photos,
 * unpublished trial reports).
 */
class CustomerAccessTest extends TestCase
{
    use RefreshDatabase;

    private User $customer;
    private string $customerToken;
    private string $viewerToken;
    private Project $ownProject;
    private Project $otherProject;
    private JO $ownJo;
    private JO $otherJo;

    protected function setUp(): void
    {
        parent::setUp();

        $this->customer = User::create([
            'name' => 'Budi (ADM)',
            'username' => 'adm-budi',
            'password' => Hash::make('rahasia123'),
            'role' => 'customer',
            'customer_name' => 'PT Astra Daihatsu Motor',
        ]);
        $viewer = User::create([
            'name' => 'Viewer',
            'email' => 'viewer@test.com',
            'password' => Hash::make('secret'),
            'role' => 'viewer',
        ]);
        $this->customerToken = $this->customer->createToken('t')->plainTextToken;
        $this->viewerToken = $viewer->createToken('t')->plainTextToken;

        // Same customer, written slightly differently: still theirs.
        $this->ownProject = Project::create(['name' => 'HB24', 'customer' => '  pt astra daihatsu motor ']);
        $this->otherProject = Project::create(['name' => 'K2SA', 'customer' => 'PT Toyota Boshoku Indonesia']);
        Project::create(['name' => 'Tanpa JO', 'customer' => 'PT Astra Daihatsu Motor', 'is_system' => true]);

        $this->ownJo = $this->ownProject->jos()->create(['jo_number' => '126.110', 'product' => 'Die', 'type' => 'PROGRESSIVE']);
        $this->otherJo = $this->otherProject->jos()->create(['jo_number' => '200.001', 'product' => 'Die', 'type' => 'PROGRESSIVE']);

        $category = $this->ownJo->categories()->create(['label' => 'PART', 'kind' => 'Part']);
        $item = $category->items()->create([
            'no' => '1',
            'description' => 'Upper Die Shoe',
            'qty' => 1,
            'is_subcont' => true,
            'subcont_supplier' => 'PT Supplier Rahasia',
            'subcont_notes' => 'Harga nego 2jt',
        ]);
        $material = $item->controls()->create(['process' => 'Material', 'status' => 'Problem', 'notes' => 'Material telat, supplier bermasalah']);
        $material->poTracking()->create(['supplier' => 'PT Baja Makmur', 'po_no' => 'PO-123']);
        $material->photos()->create(['name' => 'a.jpg', 'path' => 'process-photos/a.jpg']);
        $item->controls()->create(['process' => 'Machining', 'status' => 'In Progress', 'notes' => '']);

        $this->ownJo->activities()->create(['message' => 'Internal: status diubah oleh Andi']);
    }

    private function asCustomer()
    {
        return $this->withHeader('Authorization', 'Bearer ' . $this->customerToken);
    }

    public function test_customer_lists_only_their_own_projects(): void
    {
        $response = $this->asCustomer()->getJson('/api/projects')->assertOk();

        $this->assertSame([$this->ownProject->id], array_column($response->json('data'), 'id'));
    }

    public function test_customer_without_customer_name_sees_nothing(): void
    {
        $orphan = User::create([
            'name' => 'Orphan', 'username' => 'orphan', 'password' => Hash::make('rahasia123'),
            'role' => 'customer', 'customer_name' => null,
        ]);
        $token = $orphan->createToken('t')->plainTextToken;

        $this->withHeader('Authorization', 'Bearer ' . $token)
            ->getJson('/api/projects')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_customer_cannot_open_another_customers_project_or_jo(): void
    {
        $this->asCustomer()->getJson("/api/projects/{$this->otherProject->id}")->assertNotFound();
        $this->asCustomer()->getJson("/api/jos/{$this->otherJo->id}")->assertNotFound();
        $this->asCustomer()->getJson("/api/jos/{$this->otherJo->id}/trial-sessions")->assertNotFound();

        $this->asCustomer()->getJson("/api/projects/{$this->ownProject->id}")->assertOk();
        $this->asCustomer()->getJson("/api/jos/{$this->ownJo->id}")->assertOk();
    }

    public function test_customer_cannot_use_internal_endpoints(): void
    {
        $this->asCustomer()->getJson('/api/trackers/po')->assertForbidden();
        $this->asCustomer()->getJson('/api/trackers/subcont')->assertForbidden();
        $this->asCustomer()->getJson('/api/partners')->assertForbidden();
        $this->asCustomer()->getJson('/api/customer-accounts')->assertForbidden();
        $this->asCustomer()->postJson('/api/projects', ['name' => 'X', 'customer' => 'Y'])->assertForbidden();
    }

    public function test_customer_payload_leaves_out_internal_details(): void
    {
        $jo = $this->asCustomer()->getJson('/api/projects')->assertOk()->json('data.0.jos.0');

        $this->assertSame([], $jo['activities']);
        $item = $jo['categories'][0]['items'][0];
        $this->assertNull($item['subcontSupplier']);
        $this->assertNull($item['subcontNotes']);

        $material = collect($item['controls'])->firstWhere('process', 'Material');
        $this->assertSame('Problem', $material['status']);
        $this->assertSame('', $material['notes']);
        $this->assertNull($material['poTracking']);
        $this->assertSame([], $material['photos']);

        $json = json_encode($jo);
        foreach (['PT Baja Makmur', 'PO-123', 'PT Supplier Rahasia', 'Harga nego', 'supplier bermasalah', 'Internal: status', 'a.jpg'] as $secret) {
            $this->assertStringNotContainsString($secret, $json);
        }
    }

    public function test_viewer_still_sees_internal_details(): void
    {
        $jo = $this->withHeader('Authorization', 'Bearer ' . $this->viewerToken)
            ->getJson('/api/projects')->assertOk()->json('data');

        $this->assertCount(3, $jo);
        $own = collect($jo)->firstWhere('id', $this->ownProject->id)['jos'][0];
        $material = collect($own['categories'][0]['items'][0]['controls'])->firstWhere('process', 'Material');
        $this->assertSame('Material telat, supplier bermasalah', $material['notes']);
        $this->assertSame('PT Baja Makmur', $material['poTracking']['supplier']);
        $this->assertCount(1, $own['activities']);
    }

    public function test_customer_only_gets_published_trial_reports_as_published(): void
    {
        $header = ['update_date' => '2026-12-10', 'customer' => 'PT ADM', 'job_no' => '126.110', 'pic_name' => 'Andi', 'approved_by_name' => 'Budi'];
        $draft = TrialSession::create(['jo_id' => $this->ownJo->id, 'name' => 'Trial 2 (draft)', 'trial_date' => '2026-12-10'] + $header);
        $published = TrialSession::create($header + [
            'jo_id' => $this->ownJo->id,
            'name' => 'Trial 1 - diedit lagi',
            'trial_date' => '2026-12-01',
            'published_snapshot' => ['name' => 'Trial 1', 'trialDate' => '2026-12-01', 'findings' => [['id' => 'f1', 'order' => 1]]],
            'last_published_at' => now(),
        ]);
        $published->findings()->create(['order' => 1]); // a draft finding added after publishing

        $list = $this->asCustomer()->getJson("/api/jos/{$this->ownJo->id}/trial-sessions")->assertOk()->json('data');
        $this->assertSame([$published->id], array_column($list, 'id'));
        $this->assertSame('Trial 1', $list[0]['name']);
        $this->assertSame([], $list[0]['findings']);
        $this->assertSame('Trial 1', $list[0]['publishedSnapshot']['name']);

        $this->asCustomer()->getJson("/api/trial-sessions/{$draft->id}")->assertNotFound();
        $this->asCustomer()->getJson("/api/trial-sessions/{$published->id}")->assertOk()->assertJsonPath('data.findings', []);

        // Same rule inside the projects payload.
        $sessions = $this->asCustomer()->getJson('/api/projects')->json('data.0.jos.0.trialSessions');
        $this->assertSame([$published->id], array_column($sessions, 'id'));
    }

    public function test_customer_login_returns_their_customer(): void
    {
        $this->postJson('/api/auth/login', ['username' => 'adm-budi', 'password' => 'rahasia123'])
            ->assertOk()
            ->assertJsonPath('user.role', 'customer')
            ->assertJsonPath('user.customerName', 'PT Astra Daihatsu Motor');

        $this->asCustomer()->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('user.customerName', 'PT Astra Daihatsu Motor');
    }

    public function test_deactivated_account_cannot_log_in(): void
    {
        $this->customer->update(['is_active' => false]);

        $this->postJson('/api/auth/login', ['username' => 'adm-budi', 'password' => 'rahasia123'])
            ->assertStatus(422)
            ->assertJsonPath('errors.username.0', 'Akun ini sudah dinonaktifkan. Hubungi admin MATRIX.');
    }
}
