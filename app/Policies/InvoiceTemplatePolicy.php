<?php

namespace App\Policies;

use App\Models\InvoiceTemplate;
use App\Models\User;
use Illuminate\Auth\Access\Response;

/**
 * Built-in templates are visible to everyone and changeable by no one. Custom templates are private to their
 * owner; another user's template answers 404.
 */
class InvoiceTemplatePolicy
{
    /**
     * Determine whether the user can view any models.
     */
    public function viewAny(User $user): bool
    {
        return true;
    }

    /**
     * Determine whether the user can view the model.
     */
    public function view(User $user, InvoiceTemplate $template): Response
    {
        return $template->is_system ? Response::allow() : $this->owns($user, $template);
    }

    /**
     * Determine whether the user can create models.
     */
    public function create(User $user): bool
    {
        return true;
    }

    /**
     * Determine whether the user can update the model.
     */
    public function update(User $user, InvoiceTemplate $template): Response
    {
        return $template->is_system ? Response::deny('Built-in templates cannot be changed. Duplicate it to customize.') : $this->owns($user, $template);
    }

    /**
     * Determine whether the user can delete the model.
     */
    public function delete(User $user, InvoiceTemplate $template): Response
    {
        return $template->is_system ? Response::deny('Built-in templates cannot be deleted.') : $this->owns($user, $template);
    }

    private function owns(User $user, InvoiceTemplate $template): Response
    {
        return $template->user()->is($user) ? Response::allow() : Response::denyAsNotFound();
    }
}
