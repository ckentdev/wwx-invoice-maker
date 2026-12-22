<?php

use App\Support\SharedFiles;

$currencies = json_decode((string) file_get_contents(SharedFiles::path('currencies.json')), true)['currencies'] ?? [];

return [

    /*
    |--------------------------------------------------------------------------
    | Currencies
    |--------------------------------------------------------------------------
    |
    | ISO 4217 code => usual minor-unit digits. Shared with the frontend through shared/currencies.json.
    |
    */

    'currencies' => array_column($currencies, 'decimals', 'code'),

    /*
    |--------------------------------------------------------------------------
    | Invoice email
    |--------------------------------------------------------------------------
    |
    | Delivery attempts per email (the first try plus retries for temporary failures, such as a mail server that
    | cannot be reached), and the seconds to wait before each retry. A permanent failure (a refused address,
    | wrong credentials) is not retried; the user can retry it by hand after fixing the cause.
    |
    | User-supplied SMTP servers may not point at private or reserved network addresses (so they cannot be used
    | to reach internal services), and only the usual mail ports are allowed.
    |
    */

    // Where the SPA runs, for links in notification emails (the first of FRONTEND_URL's comma-separated origins).
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:5174'),

    'email' => [
        'max_attempts' => (int) env('INVOICE_EMAIL_MAX_ATTEMPTS', 4),
        'backoff' => array_map('intval', explode(',', (string) env('INVOICE_EMAIL_BACKOFF', '60,300,900'))),
        'smtp_timeout' => (int) env('INVOICE_EMAIL_SMTP_TIMEOUT', 20),
        'smtp_ports' => [25, 465, 587, 2525],
        'allow_private_smtp_hosts' => (bool) env('INVOICE_EMAIL_ALLOW_PRIVATE_SMTP_HOSTS', false),
    ],

    /*
    |--------------------------------------------------------------------------
    | Limits
    |--------------------------------------------------------------------------
    */

    'max_line_items' => 500,

    'max_extra_charges' => 10,

    'logo_max_kilobytes' => 2048,

    'logo_max_dimension' => 2000,

    /*
    |--------------------------------------------------------------------------
    | PDF rendering
    |--------------------------------------------------------------------------
    |
    | Invoices are printed by headless Chrome or Edge through resources/pdf/render.mjs (needs Node and the
    | puppeteer-core package). Leave the browser path empty to use the first browser found in the usual places.
    |
    */

    'pdf' => [
        'node_binary' => env('PDF_NODE_BINARY', 'node'),
        'browser_path' => env('PDF_BROWSER_PATH'),
        'timeout' => (int) env('PDF_TIMEOUT', 45),
        // Needed when Chromium runs as root in a container.
        'no_sandbox' => (bool) env('PDF_NO_SANDBOX', false),
        // Needed on hosts that cap processes/threads per account (e.g. CloudLinux shared hosting).
        'single_process' => (bool) env('PDF_SINGLE_PROCESS', false),
        // Send jobs to the long-running render service (php artisan app:pdf-service) instead of starting Node per
        // request. Needed where the web server caps address space below what Chrome reserves (shared hosting).
        'service' => (bool) env('PDF_SERVICE', false),
        'service_socket' => storage_path('app/pdf-service.sock'),
        'link_lifetime_minutes' => 5,
    ],

];
