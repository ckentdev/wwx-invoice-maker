<?php

namespace App\Console\Commands;

use App\Services\Pdf\ChromePdfRenderer;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Symfony\Component\Process\Process;

/**
 * Runs the PDF render service (resources/pdf/server.mjs) in the foreground until it stops. Used with PDF_SERVICE=true
 * on hosts where Chrome cannot start inside a web request; keep it running from cron, for example
 * `flock -n storage/app/pdf-service.lock php artisan app:pdf-service` every minute. Exits at once if a service
 * is already listening.
 */
#[Signature('app:pdf-service')]
#[Description('Run the PDF render service that web requests send their PDF jobs to')]
class PdfService extends Command
{
    public function handle(): int
    {
        $jobs = storage_path('app/pdf-jobs');
        File::ensureDirectoryExists($jobs);

        $process = new Process(
            [config('invoices.pdf.node_binary'), resource_path('pdf/server.mjs'), config('invoices.pdf.service_socket'), $jobs],
            base_path(),
            ChromePdfRenderer::environment(sys_get_temp_dir()),
            null,
            null,
        );

        return $process->run(fn (string $type, string $output) => $this->output->write($output));
    }
}
