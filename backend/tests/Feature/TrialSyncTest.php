<?php

namespace Tests\Feature;

use App\Models\JO;
use App\Models\Project;
use App\Models\TrialEntry;
use App\Models\TrialEntryPhoto;
use App\Models\TrialFinding;
use App\Models\TrialSession;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/**
 * The browser creates IDs first and may repeat a request whose response was lost,
 * so the server has to use those IDs and treat a repeat as already done.
 */
class TrialSyncTest extends TestCase
{
    use RefreshDatabase;

    private JO $jo;

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create(['role' => 'controller']);
        $this->withToken($user->createToken('test-token')->plainTextToken);

        $project = Project::create(['name' => 'Project', 'customer' => 'PT Astra', 'company' => 'MMI']);
        $this->jo = $project->jos()->create([
            'jo_number' => 'JO-SYNC-01',
            'product' => 'Fender Die',
            'type' => 'Die',
            'target_date' => '2026-09-30',
        ]);
    }

    private function makeSession(array $overrides = []): TrialSession
    {
        return $this->jo->trialSessions()->create(array_merge([
            'name' => 'T0',
            'trial_date' => '2026-09-10',
            'update_date' => '2026-09-10',
            'customer' => 'PT Astra',
            'job_no' => 'JO-SYNC-01',
            'pic_name' => 'Staff',
            'approved_by_name' => 'Lead',
        ], $overrides));
    }

    public function test_added_finding_uses_the_browser_entry_ids(): void
    {
        $session = $this->makeSession();
        $ids = [
            'problems' => (string) Str::uuid(),
            'causes' => (string) Str::uuid(),
            'correctiveActions' => (string) Str::uuid(),
        ];

        $this->postJson("/api/trial-sessions/{$session->id}/findings", [
            'id' => (string) Str::uuid(),
            'entryIds' => $ids,
        ])->assertStatus(201);

        foreach ($ids as $section => $id) {
            $this->assertSame($section, TrialEntry::find($id)?->section);
        }
        $this->patchJson("/api/trial-entries/{$ids['problems']}", ['text' => 'Burr'])->assertOk();
    }

    public function test_repeating_add_finding_does_not_add_a_second_one(): void
    {
        $session = $this->makeSession();
        $payload = ['id' => (string) Str::uuid()];

        $this->postJson("/api/trial-sessions/{$session->id}/findings", $payload)->assertStatus(201);
        $this->postJson("/api/trial-sessions/{$session->id}/findings", $payload)->assertOk();

        $this->assertSame(1, TrialFinding::count());
        $this->assertSame(3, TrialEntry::count());
    }

    public function test_repeating_create_report_returns_the_same_report(): void
    {
        $payload = ['id' => (string) Str::uuid(), 'name' => 'T1'];

        $this->postJson("/api/jos/{$this->jo->id}/trial-sessions", $payload)->assertStatus(201);
        $this->postJson("/api/jos/{$this->jo->id}/trial-sessions", $payload)
            ->assertOk()
            ->assertJsonPath('data.id', $payload['id']);

        $this->assertSame(1, TrialSession::count());
        $this->assertSame(1, TrialFinding::count());
    }

    public function test_repeating_add_entry_does_not_add_a_second_one(): void
    {
        $finding = $this->makeSession()->findings()->create(['order' => 1]);
        $payload = ['id' => (string) Str::uuid(), 'section' => 'causes'];

        $this->postJson("/api/trial-findings/{$finding->id}/entries", $payload)->assertStatus(201);
        $this->postJson("/api/trial-findings/{$finding->id}/entries", $payload)->assertOk();

        $this->assertSame(1, TrialEntry::count());
    }

    public function test_photo_keeps_the_browser_id_and_a_repeat_stores_nothing_new(): void
    {
        Storage::fake('public');
        $finding = $this->makeSession()->findings()->create(['order' => 1]);
        $entry = $finding->entries()->create(['section' => 'problems', 'order' => 1, 'text' => '']);
        $id = (string) Str::uuid();

        foreach ([201, 200] as $expected) {
            $this->post("/api/trial-entries/{$entry->id}/photos", [
                'id' => $id,
                'photo' => UploadedFile::fake()->image('burr.jpg', 40, 40),
            ], ['Accept' => 'application/json'])
                ->assertStatus($expected)
                ->assertJsonPath('data.id', $id);
        }

        $this->assertSame(1, TrialEntryPhoto::count());
        $this->assertCount(1, Storage::disk('public')->allFiles());
        $this->deleteJson("/api/trial-entry-photos/{$id}")->assertOk();
    }

    public function test_duplicate_uses_the_browser_id_and_the_chosen_date(): void
    {
        $source = $this->makeSession();
        $finding = $source->findings()->create(['order' => 1]);
        $finding->entries()->create(['section' => 'problems', 'order' => 1, 'text' => 'Burr']);
        $payload = [
            'id' => (string) Str::uuid(),
            'name' => 'T1',
            'trialDate' => '2026-10-05',
            'updateDate' => '2026-10-05',
        ];

        $this->postJson("/api/trial-sessions/{$source->id}/duplicate", $payload)
            ->assertStatus(201)
            ->assertJsonPath('data.id', $payload['id'])
            ->assertJsonPath('data.trialDate', '2026-10-05')
            ->assertJsonPath('data.updateDate', '2026-10-05')
            ->assertJsonPath('data.findings.0.problems.0.text', 'Burr');
        $this->postJson("/api/trial-sessions/{$source->id}/duplicate", $payload)->assertOk();

        $this->assertSame(2, TrialSession::count());
    }

    public function test_duplicate_has_no_photos(): void
    {
        $source = $this->makeSession();
        $finding = $source->findings()->create(['order' => 1]);
        $entry = $finding->entries()->create(['section' => 'problems', 'order' => 1, 'text' => '']);
        $entry->photos()->create(['name' => 'a.jpg', 'path' => 'photos/a.jpg', 'added_at' => now()]);

        $this->postJson("/api/trial-sessions/{$source->id}/duplicate", ['name' => 'T1'])
            ->assertStatus(201)
            ->assertJsonCount(0, 'data.findings.0.problems.0.photos');

        $this->assertSame(1, TrialEntryPhoto::count());
    }

    public function test_duplicate_of_a_published_report_is_not_published(): void
    {
        $source = $this->makeSession([
            'published_snapshot' => ['name' => 'T0'],
            'last_published_at' => now(),
        ]);

        $this->postJson("/api/trial-sessions/{$source->id}/duplicate", ['name' => 'T1'])
            ->assertStatus(201)
            ->assertJsonPath('data.publishedSnapshot', null)
            ->assertJsonPath('data.lastPublishedAt', null);
    }

    public function test_header_fields_can_be_cleared(): void
    {
        $session = $this->makeSession();

        $this->patchJson("/api/trial-sessions/{$session->id}", [
            'customer' => '', 'jobNo' => '', 'picName' => '', 'approvedByName' => '',
        ])->assertOk();

        $session->refresh();
        $this->assertSame(
            ['', '', '', ''],
            [$session->customer, $session->job_no, $session->pic_name, $session->approved_by_name],
        );
    }

    public function test_an_empty_name_or_date_is_rejected_not_silently_ignored(): void
    {
        $session = $this->makeSession();

        foreach (['name', 'trialDate', 'updateDate'] as $field) {
            $this->patchJson("/api/trial-sessions/{$session->id}", [$field => ''])->assertStatus(422);
        }

        $this->assertSame('T0', $session->refresh()->name);
    }
}
