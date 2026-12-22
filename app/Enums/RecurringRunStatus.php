<?php

namespace App\Enums;

enum RecurringRunStatus: string
{
    case Pending = 'pending';
    case Running = 'running';
    case Succeeded = 'succeeded';
    case Failed = 'failed';
    /** Not generated because the recurring invoice was paused, canceled or deleted before it ran. */
    case Skipped = 'skipped';
}
