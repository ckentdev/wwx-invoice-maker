<?php

namespace App\Services\Email;

use App\Exceptions\EmailConfigurationException;
use Illuminate\Support\Facades\Log;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Throwable;

/**
 * Why a send failed, in words safe to show the user, and whether trying again later could help. Temporary
 * problems (the server cannot be reached, 4xx replies) are retried; refusals and bad credentials are not.
 */
final readonly class EmailFailure
{
    private const NETWORK = '/could not be established|connection (?:refused|timed out|reset)|timed out|unable to connect|getaddrinfo|name or service not known|network is unreachable|no route to host/i';

    public function __construct(public string $message, public bool $transient) {}

    public static function from(Throwable $error): self
    {
        if ($error instanceof EmailConfigurationException) {
            return new self($error->getMessage(), false);
        }

        if ($error instanceof TransportExceptionInterface) {
            $raw = self::clean($error->getMessage());
            $code = $error->getCode() >= 400 && $error->getCode() < 600 ? $error->getCode() : (preg_match('/\b([45]\d\d)\b/', $raw, $match) ? (int) $match[1] : 0);

            if (preg_match('/authenticat|credentials|535\b/i', $raw)) {
                return new self('The mail server did not accept the username or password. Check your SMTP settings.', false);
            }
            if (preg_match(self::NETWORK, $raw)) {
                return new self('The mail server could not be reached. '.$raw, true);
            }
            if ($code >= 400 && $code < 500) {
                return new self('The mail server is temporarily unavailable: '.$raw, true);
            }

            return new self('The mail server refused the email: '.$raw, false);
        }

        Log::error('Invoice email failed unexpectedly', ['exception' => $error]);

        return new self('The email could not be sent because of an unexpected error.', false);
    }

    /**
     * One line, without control characters, short enough to show.
     */
    private static function clean(string $message): string
    {
        $message = trim((string) preg_replace('/\s+/', ' ', $message));

        return mb_strlen($message) > 300 ? mb_substr($message, 0, 297).'…' : $message;
    }
}
