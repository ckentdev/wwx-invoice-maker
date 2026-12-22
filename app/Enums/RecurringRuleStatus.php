<?php

namespace App\Enums;

enum RecurringRuleStatus: string
{
    /** Invoices are generated on schedule. */
    case Active = 'active';
    /** No invoices are generated until resumed; missed dates are skipped, not caught up. */
    case Paused = 'paused';
    /** The end date or the number of invoices was reached. */
    case Completed = 'completed';
    /** Future runs were canceled by the user. */
    case Canceled = 'canceled';
}
