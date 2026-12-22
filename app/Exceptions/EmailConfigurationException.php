<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * The user's email settings cannot be used to send (for example, an SMTP server on a private network). The
 * message is safe to show to the user.
 */
class EmailConfigurationException extends RuntimeException {}
