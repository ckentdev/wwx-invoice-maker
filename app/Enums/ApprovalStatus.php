<?php

namespace App\Enums;

/**
 * A recurring invoice made for review: waiting for the user, approved (its email queued or scheduled), or
 * dismissed (kept as a draft, never emailed by the automation).
 */
enum ApprovalStatus: string
{
    case Awaiting = 'awaiting';
    case Approved = 'approved';
    case Dismissed = 'dismissed';
}
