<?php

namespace Tests\Feature\Api\V1;

use App\Models\StickyNote;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StickyNoteControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_returns_401_without_a_token(): void
    {
        $this->getJson('/api/v1/sticky-notes')->assertUnauthorized();
    }

    public function test_lists_only_the_signed_in_users_notes(): void
    {
        $user = User::factory()->create();
        $own = StickyNote::factory()->for($user)->create();
        StickyNote::factory()->create();
        Sanctum::actingAs($user);

        $this->getJson('/api/v1/sticky-notes')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $own->id);
    }

    public function test_creates_a_note_with_defaults_for_the_signed_in_user(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/v1/sticky-notes', [])
            ->assertCreated()
            ->assertJsonPath('data.color', 'yellow')
            ->assertJsonPath('data.is_pinned', false);

        $this->assertDatabaseHas('sticky_notes', ['user_id' => $user->id, 'color' => 'yellow']);
    }

    public function test_ignores_an_owner_sent_in_the_payload(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/v1/sticky-notes', ['title' => 'Mine', 'user_id' => $other->id])->assertCreated();

        $this->assertDatabaseHas('sticky_notes', ['title' => 'Mine', 'user_id' => $user->id]);
    }

    public function test_updates_only_the_fields_sent(): void
    {
        $user = User::factory()->create();
        $note = StickyNote::factory()->for($user)->create(['title' => 'Keep', 'body' => 'Old']);
        Sanctum::actingAs($user);

        $this->patchJson("/api/v1/sticky-notes/{$note->id}", ['body' => 'New', 'pos_x' => 40])
            ->assertOk()
            ->assertJsonPath('data.title', 'Keep')
            ->assertJsonPath('data.body', 'New')
            ->assertJsonPath('data.pos_x', 40);
    }

    public function test_updating_another_users_note_returns_404(): void
    {
        $note = StickyNote::factory()->create(['body' => 'Private']);
        Sanctum::actingAs(User::factory()->create());

        $this->patchJson("/api/v1/sticky-notes/{$note->id}", ['body' => 'Changed'])->assertNotFound();

        $this->assertDatabaseHas('sticky_notes', ['id' => $note->id, 'body' => 'Private']);
    }

    public function test_deletes_the_users_own_note(): void
    {
        $user = User::factory()->create();
        $note = StickyNote::factory()->for($user)->create();
        Sanctum::actingAs($user);

        $this->deleteJson("/api/v1/sticky-notes/{$note->id}")->assertNoContent();

        $this->assertModelMissing($note);
    }

    public function test_deleting_another_users_note_returns_404(): void
    {
        $note = StickyNote::factory()->create();
        Sanctum::actingAs(User::factory()->create());

        $this->deleteJson("/api/v1/sticky-notes/{$note->id}")->assertNotFound();

        $this->assertModelExists($note);
    }

    public function test_rejects_an_unknown_color_with_422(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->postJson('/api/v1/sticky-notes', ['color' => 'orange'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['color' => 'The selected color is invalid.']);
    }
}
