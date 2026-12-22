<?php

namespace App\Enums;

enum SmtpEncryption: string
{
    /** STARTTLS, usually on port 587. */
    case Tls = 'tls';
    /** Implicit TLS, usually on port 465. */
    case Ssl = 'ssl';
    case None = 'none';
}
