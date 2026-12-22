<?php

namespace App\Policies;

use App\Models\InvoiceEmailTemplate;
use App\Models\User;
use Illuminate\Auth\Access\Response;

/**
 * Email templates are private to their owner; another user's template answers 404.
 */
class InvoiceEmailTemplatePolicy
{
    public function update(User $user, InvoiceEmailTemplate $template): Response
    {
        return $template->user_id === $user->id ? Response::allow() : Response::denyAsNotFound();
    }

    public function delete(User $user, InvoiceEmailTemplate $template): Response
    {
        return $this->update($user, $template);
    }
}
