<?php

namespace App\Policies;

use App\Models\Contact;
use App\Models\User;
use Illuminate\Auth\Access\Response;

/**
 * Contacts are private to their owner; another user's contact answers 404.
 */
class ContactPolicy
{
    public function view(User $user, Contact $contact): Response
    {
        return $this->owns($user, $contact);
    }

    public function update(User $user, Contact $contact): Response
    {
        return $this->owns($user, $contact);
    }

    public function delete(User $user, Contact $contact): Response
    {
        return $this->owns($user, $contact);
    }

    private function owns(User $user, Contact $contact): Response
    {
        return $contact->user_id === $user->id ? Response::allow() : Response::denyAsNotFound();
    }
}
