<?php

namespace Tests\Feature;

use App\Models\Item;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

/** Partial updates of a Subcont entry must only touch the fields that were sent. */
class SubcontUpdateTest extends TestCase
{
    use RefreshDatabase;

    private Item $item;

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::create([
            'name' => 'Controller',
            'email' => 'c@test.com',
            'password' => Hash::make('secret'),
            'role' => 'controller',
        ]);
        $this->withHeader('Authorization', 'Bearer ' . $user->createToken('t')->plainTextToken);

        $project = Project::create(['name' => 'P', 'customer' => 'C']);
        $jo = $project->jos()->create(['jo_number' => 'JO-SC', 'product' => 'P', 'type' => 'PROGRESSIVE']);
        $category = $jo->categories()->create(['label' => 'PARTS', 'kind' => 'Part']);
        $this->item = $category->items()->create([
            'no' => '1',
            'description' => 'Punch',
            'is_subcont' => true,
            'subcont_supplier' => 'PRO-TECH',
            'subcont_process' => 'Wirecut',
            'subcont_status' => 'In Progress',
            'subcont_notes' => 'urgent',
            'arrival_target_date' => '2026-12-30',
        ]);
        $this->item->controls()->create(['process' => 'Wirecut', 'status' => 'In Progress SC']);
    }

    private function send(array $payload)
    {
        return $this->patchJson("/api/items/{$this->item->id}/subcont", $payload)->assertOk();
    }

    private function control()
    {
        return $this->item->controls()->where('process', 'Wirecut')->first();
    }

    private function assertDetailsKept(): void
    {
        $item = $this->item->fresh();
        $this->assertSame('PRO-TECH', $item->subcont_supplier);
        $this->assertSame('Wirecut', $item->subcont_process);
        $this->assertSame('2026-12-30', $item->arrival_target_date->format('Y-m-d'));
    }

    public function test_status_change_without_supplier_succeeds_and_keeps_details(): void
    {
        $this->send(['isSubcont' => true, 'subcontStatus' => 'Done', 'subcontNotes' => 'urgent']);

        $this->assertDetailsKept();
        $this->assertSame('Done', $this->item->fresh()->subcont_status);
        $this->assertNotNull($this->item->fresh()->subcont_done_at);
        $this->assertSame('Done', $this->control()->status);
    }

    public function test_edit_dialog_keeps_status_process_and_control(): void
    {
        foreach (['Done', 'Problem'] as $status) {
            $this->send(['isSubcont' => true, 'subcontStatus' => $status, 'subcontNotes' => 'n']);
            $doneAt = $this->item->fresh()->subcont_done_at;

            $this->send([
                'isSubcont' => true,
                'subcontSupplier' => 'NEW VENDOR',
                'arrivalTargetDate' => '2027-01-05',
                'subcontNotes' => 'n',
            ]);

            $item = $this->item->fresh();
            $this->assertSame('NEW VENDOR', $item->subcont_supplier);
            $this->assertSame($status, $item->subcont_status);
            $this->assertSame('Wirecut', $item->subcont_process);
            $this->assertEquals($doneAt, $item->subcont_done_at);
            $this->assertSame($status, $this->control()->status);
        }
    }

    public function test_fields_sent_empty_are_cleared(): void
    {
        $this->send(['isSubcont' => true, 'subcontSupplier' => '', 'arrivalTargetDate' => '', 'subcontNotes' => '']);

        $item = $this->item->fresh();
        $this->assertNull($item->subcont_supplier);
        $this->assertNull($item->arrival_target_date);
        $this->assertNull($item->subcont_notes);
    }

    public function test_restore_from_history_reopens_and_keeps_details(): void
    {
        $this->send(['isSubcont' => true, 'subcontStatus' => 'Done']);
        $this->send(['isSubcont' => true, 'subcontStatus' => 'In Progress']);

        $this->assertDetailsKept();
        $this->assertSame('In Progress', $this->item->fresh()->subcont_status);
        $this->assertNull($this->item->fresh()->subcont_done_at);
        $this->assertSame('In Progress SC', $this->control()->status);
    }

    public function test_in_progress_sc_from_jo_page_marks_a_new_item(): void
    {
        $this->item->update([
            'is_subcont' => false, 'subcont_supplier' => null, 'subcont_process' => null, 'subcont_status' => null,
        ]);

        $this->send(['isSubcont' => true, 'subcontProcess' => 'Wirecut', 'subcontStatus' => 'In Progress']);

        $item = $this->item->fresh();
        $this->assertTrue($item->is_subcont);
        $this->assertSame('Wirecut', $item->subcont_process);
        $this->assertNotNull($item->subcont_dispatch_date);
        $this->assertSame('In Progress SC', $this->control()->status);
    }

    public function test_status_change_syncs_the_sc_control_when_the_process_was_already_lost(): void
    {
        $this->item->update(['subcont_process' => null]);

        $this->send(['isSubcont' => true, 'subcontStatus' => 'Done']);

        $this->assertSame('Done', $this->control()->status);
    }

    public function test_removing_from_subcont_clears_status(): void
    {
        $this->send(['isSubcont' => true, 'subcontStatus' => 'Done']);
        $this->send(['isSubcont' => false]);

        $item = $this->item->fresh();
        $this->assertFalse($item->is_subcont);
        $this->assertNull($item->subcont_status);
        $this->assertNull($item->subcont_done_at);
    }
}
