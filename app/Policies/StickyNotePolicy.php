<?php

namespace App\Policies;

use App\Models\StickyNote;
use App\Models\User;
use Illuminate\Auth\Access\Response;

/**
 * Sticky notes are private to their owner; another user's note answers 404.
 */
class StickyNotePolicy
{
    /**
     * Determine whether the user can update the model.
     */
    public function update(User $user, StickyNote $stickyNote): Response
    {
        return $this->owns($user, $stickyNote);
    }

    /**
     * Determine whether the user can delete the model.
     */
    public function delete(User $user, StickyNote $stickyNote): Response
    {
        return $this->owns($user, $stickyNote);
    }

    private function owns(User $user, StickyNote $stickyNote): Response
    {
        return $stickyNote->user()->is($user) ? Response::allow() : Response::denyAsNotFound();
    }
}
