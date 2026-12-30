<?php

namespace Tests\Feature;

use App\Models\Control;
use App\Models\Item;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class PoTrackingUpdateTest extends TestCase
{
    use RefreshDatabase;

    private Item $item;
    private Control $material;
    private Control $arrival;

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
        $jo = $project->jos()->create(['jo_number' => 'JO-PO', 'product' => 'P', 'type' => 'PROGRESSIVE']);
        $category = $jo->categories()->create(['label' => 'PARTS', 'kind' => 'Part']);
        $this->item = $category->items()->create(['no' => '1', 'description' => 'Die block']);
        $this->material = $this->item->controls()->create(['process' => 'Material', 'status' => 'In Progress']);
        $this->arrival = $this->item->controls()->create(['process' => 'Arrival', 'status' => 'Not Started']);
    }

    private function send(array $payload)
    {
        return $this->patchJson("/api/controls/{$this->material->id}/po-tracking", $payload)->assertOk();
    }

    public function test_edit_without_status_is_saved(): void
    {
        $this->send(['supplier' => 'PT Baja', 'poNo' => 'PO-9', 'poDate' => '', 'targetArrival' => '', 'notes' => '', 'qty' => 4]);

        $tracking = $this->material->fresh()->poTracking;
        $this->assertSame('PT Baja', $tracking->supplier);
        $this->assertSame('PO-9', $tracking->po_no);
        $this->assertSame(4, $this->item->fresh()->qty);
        $this->assertSame('In Progress', $this->material->fresh()->status);
    }

    public function test_cleared_target_arrival_stays_cleared(): void
    {
        $this->send(['targetArrival' => '2027-01-10']);
        $this->material->update(['target_date' => '2027-01-10']); // as PO Tracker's "add item" stores it
        $this->send(['targetArrival' => '']);

        $this->assertNull($this->material->fresh()->poTracking->target_arrival);
        $this->assertNull($this->arrival->fresh()->target_date);
        $this->assertNull($this->material->fresh()->target_date);
        $this->assertNull($this->item->fresh()->arrival_target_date);
    }

    public function test_a_material_date_of_its_own_is_not_touched(): void
    {
        $this->material->update(['target_date' => '2027-01-02']);

        $this->send(['targetArrival' => '2027-01-10']);
        $this->send(['targetArrival' => '']);

        $this->assertSame('2027-01-02', $this->material->fresh()->target_date->format('Y-m-d'));
    }

    public function test_status_change_with_an_empty_date_does_not_clear_it(): void
    {
        $this->arrival->update(['target_date' => '2027-01-10']);

        $this->send(['status' => 'Done', 'targetArrival' => '']);

        $this->assertSame('2027-01-10', $this->arrival->fresh()->target_date->format('Y-m-d'));
    }

    public function test_done_then_restore_reopens_both_steps(): void
    {
        $this->send(['status' => 'Done']);
        $this->assertSame('Done', $this->material->fresh()->status);
        $this->assertSame('Done', $this->arrival->fresh()->status);

        $this->send(['status' => 'In Progress', 'problemNotes' => '']);

        foreach ([$this->material->fresh(), $this->arrival->fresh()] as $control) {
            $this->assertSame('In Progress', $control->status);
        }
    }

    public function test_problem_notes_are_cleared_when_the_problem_is_resolved(): void
    {
        $this->send(['status' => 'Problem', 'problemNotes' => 'cracked']);
        $this->assertSame('cracked', $this->arrival->fresh()->notes);

        $this->send(['status' => 'In Progress']);

        $this->assertSame('', (string) $this->arrival->fresh()->notes);
    }
}
