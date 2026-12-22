<?php

namespace App\Services\Pdf;

use App\Contracts\PdfRenderer;
use App\Exceptions\PdfRenderingException;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Symfony\Component\Process\Exception\ProcessTimedOutException;
use Symfony\Component\Process\Process;

/**
 * Prints HTML to PDF with headless Chrome or Edge through resources/pdf/render.mjs (puppeteer-core). The browser
 * comes from PDF_BROWSER_PATH, or the first one found in the usual install locations. With PDF_SERVICE=true the job
 * goes to the render service (resources/pdf/server.mjs) instead of a Node process started by this request.
 */
class ChromePdfRenderer implements PdfRenderer
{
    private const BROWSER_CANDIDATES = [
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ];

    public static function browserPath(): ?string
    {
        $configured = config('invoices.pdf.browser_path');
        if (is_string($configured) && $configured !== '') {
            return is_file($configured) ? $configured : null;
        }

        foreach (self::BROWSER_CANDIDATES as $candidate) {
            if (is_file($candidate)) {
                return $candidate;
            }
        }

        return null;
    }

    /**
     * The variables the renderer needs, passed explicitly. Under a web server PHP's environment is often reduced,
     * and Symfony Process only forwards variables also present in $_SERVER, so PATH (needed to start the
     * browser) and the temp folder would otherwise be missing.
     *
     * @return array<string, string>
     */
    public static function environment(string $temp): array
    {
        $variables = ['TEMP' => $temp, 'TMP' => $temp, 'TMPDIR' => $temp];
        foreach (['PATH' => ['PATH', 'Path'], 'SYSTEMROOT' => ['SYSTEMROOT', 'SystemRoot'], 'HOME' => ['HOME']] as $name => $candidates) {
            foreach ($candidates as $candidate) {
                $value = getenv($candidate);
                if (is_string($value) && $value !== '') {
                    $variables[$name] = $value;
                    break;
                }
            }
        }

        return $variables;
    }

    public function render(string $html, string $footerHtml, array $page): string
    {
        $browser = self::browserPath() ?? throw new PdfRenderingException('No Chrome or Edge browser was found. Set PDF_BROWSER_PATH.');
        $timeout = (int) config('invoices.pdf.timeout');
        $directory = storage_path('app/pdf-jobs/'.Str::uuid());
        File::ensureDirectoryExists($directory);

        try {
            File::put("{$directory}/job.json", json_encode([
                'browser' => $browser,
                'html' => $html,
                'footer' => $footerHtml,
                'width' => $page['width'],
                'height' => $page['height'],
                'margin' => $page['margin'],
                'output' => "{$directory}/invoice.pdf",
                // A fresh browser profile inside the job folder, removed with it.
                'profile' => "{$directory}/profile",
                'timeoutMs' => $timeout * 1000,
                'noSandbox' => (bool) config('invoices.pdf.no_sandbox'),
                'singleProcess' => (bool) config('invoices.pdf.single_process'),
            ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));

            if (config('invoices.pdf.service')) {
                $this->renderThroughService("{$directory}/job.json", $timeout);
            } else {
                $this->renderInProcess($directory, $timeout);
            }

            if (! File::exists("{$directory}/invoice.pdf")) {
                Log::error('PDF rendering finished without a file.');

                throw new PdfRenderingException('The PDF renderer failed.');
            }

            return File::get("{$directory}/invoice.pdf");
        } catch (ProcessTimedOutException $exception) {
            Log::error('PDF rendering timed out.', ['timeout' => $timeout]);

            throw new PdfRenderingException('The PDF renderer timed out.', previous: $exception);
        } finally {
            File::deleteDirectory($directory);
        }
    }

    private function renderInProcess(string $directory, int $timeout): void
    {
        $process = new Process([config('invoices.pdf.node_binary'), resource_path('pdf/render.mjs'), "{$directory}/job.json"], base_path(), self::environment($directory), null, $timeout + 15);
        $process->run();

        if (! $process->isSuccessful()) {
            Log::error('PDF rendering failed.', ['exit' => $process->getExitCode(), 'error' => Str::limit($process->getErrorOutput(), 2000)]);

            throw new PdfRenderingException('The PDF renderer failed.');
        }
    }

    /**
     * Hands the job to resources/pdf/server.mjs over its Unix socket and waits for the one-line JSON reply.
     */
    private function renderThroughService(string $jobFile, int $timeout): void
    {
        $socket = (string) config('invoices.pdf.service_socket');
        $connection = @stream_socket_client("unix://{$socket}", $errorCode, $errorMessage, 5);
        if ($connection === false) {
            Log::error('The PDF render service is not reachable. Start it with php artisan app:pdf-service.', ['socket' => $socket, 'error' => $errorMessage]);

            throw new PdfRenderingException('The PDF render service is not running.');
        }

        try {
            // Jobs are queued behind each other, so allow for one job ahead of this one.
            stream_set_timeout($connection, 2 * ($timeout + 15));
            fwrite($connection, json_encode(['job' => $jobFile], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES)."\n");
            $line = fgets($connection);

            if (stream_get_meta_data($connection)['timed_out']) {
                Log::error('PDF rendering timed out.', ['timeout' => $timeout]);

                throw new PdfRenderingException('The PDF renderer timed out.');
            }

            $reply = json_decode((string) $line, true);
            if (! is_array($reply) || ($reply['ok'] ?? false) !== true) {
                Log::error('PDF rendering failed.', ['error' => Str::limit((string) (is_array($reply) ? ($reply['error'] ?? '') : 'No reply from the render service.'), 2000)]);

                throw new PdfRenderingException('The PDF renderer failed.');
            }
        } finally {
            fclose($connection);
        }
    }
}
