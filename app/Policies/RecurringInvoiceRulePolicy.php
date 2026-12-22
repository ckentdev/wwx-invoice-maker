<?php

namespace App\Policies;

use App\Models\RecurringInvoiceRule;
use App\Models\User;
use Illuminate\Auth\Access\Response;

/**
 * Recurring invoices are private to their owner; another user's answers 404.
 */
class RecurringInvoiceRulePolicy
{
    public function view(User $user, RecurringInvoiceRule $rule): Response
    {
        return $rule->user_id === $user->id ? Response::allow() : Response::denyAsNotFound();
    }

    public function update(User $user, RecurringInvoiceRule $rule): Response
    {
        return $this->view($user, $rule);
    }

    public function delete(User $user, RecurringInvoiceRule $rule): Response
    {
        return $this->view($user, $rule);
    }
}
