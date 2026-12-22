<?php

namespace App\Enums;

enum InvoiceActivityType: string
{
    case Created = 'created';
    case Edited = 'edited';
    case Duplicated = 'duplicated';
    case StatusChanged = 'status_changed';
    case PdfGenerated = 'pdf_generated';
    case EmailScheduled = 'email_scheduled';
    case EmailQueued = 'email_queued';
    case EmailSent = 'email_sent';
    case EmailDelivered = 'email_delivered';
    case EmailFailed = 'email_failed';
    case EmailRetried = 'email_retried';
    case EmailCanceled = 'email_canceled';
}
