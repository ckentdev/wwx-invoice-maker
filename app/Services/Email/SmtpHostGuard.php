<?php

namespace App\Services\Email;

/**
 * Keeps user-supplied SMTP servers to public mail hosts on mail ports, so the settings cannot be used to make the
 * server connect to its own internal network. Checked when settings are saved and again before every send.
 */
class SmtpHostGuard
{
    /**
     * A message saying what is wrong, or null when the server may be used.
     */
    public function problem(string $host, int $port): ?string
    {
        $ports = config('invoices.email.smtp_ports');
        if (! in_array($port, $ports, true)) {
            return 'Use one of the usual mail ports: '.implode(', ', $ports).'.';
        }

        $host = trim($host);
        $isIp = filter_var($host, FILTER_VALIDATE_IP) !== false;
        if (! $isIp && filter_var($host, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) === false) {
            return 'Enter a mail server name such as smtp.example.com.';
        }

        if (config('invoices.email.allow_private_smtp_hosts')) {
            return null;
        }

        $addresses = $isIp ? [$host] : $this->resolve($host);
        foreach ($addresses as $address) {
            if (filter_var($address, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
                return 'This mail server is on a private or local network address, which is not allowed.';
            }
        }

        return null;
    }

    /**
     * The host's IPv4 and IPv6 addresses; empty when it does not resolve (sending will then fail and say so).
     *
     * @return list<string>
     */
    protected function resolve(string $host): array
    {
        if (strtolower($host) === 'localhost' || str_ends_with(strtolower($host), '.localhost')) {
            return ['127.0.0.1'];
        }

        $addresses = gethostbynamel($host) ?: [];
        foreach (@dns_get_record($host, DNS_AAAA) ?: [] as $record) {
            if (isset($record['ipv6'])) {
                $addresses[] = $record['ipv6'];
            }
        }

        return array_values(array_unique($addresses));
    }
}
