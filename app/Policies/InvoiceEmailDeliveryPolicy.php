<?php

namespace App\Policies;

use App\Models\InvoiceEmailDelivery;
use App\Models\User;
use Illuminate\Auth\Access\Response;

/**
 * Invoice emails are private to their sender; another user's email answers 404.
 */
class InvoiceEmailDeliveryPolicy
{
    public function view(User $user, InvoiceEmailDelivery $delivery): Response
    {
        return $delivery->user_id === $user->id ? Response::allow() : Response::denyAsNotFound();
    }

    public function update(User $user, InvoiceEmailDelivery $delivery): Response
    {
        return $this->view($user, $delivery);
    }
}
