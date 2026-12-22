<?php

namespace App\Enums;

/**
 * What started an invoice email: the user, a recurring invoice, or finalizing the invoice (Settings › Automation).
 */
enum EmailSource: string
{
    case Manual = 'manual';
    case Recurring = 'recurring';
    case Finalized = 'finalized';

    public function automated(): bool
    {
        return $this !== self::Manual;
    }
}
