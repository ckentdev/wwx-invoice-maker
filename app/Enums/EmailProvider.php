<?php

namespace App\Enums;

enum EmailProvider: string
{
    /** The application's own mail service (MAIL_MAILER), sending on the user's behalf with their reply-to address. */
    case System = 'system';
    /** The user's own SMTP server. */
    case Smtp = 'smtp';
}
