<?php

namespace App\Console\Commands;

use App\Support\Layout\TemplateLibrary;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

/**
 * Run after migrating (and on every deploy) so the built-in templates match shared/templates.
 */
#[Signature('app:sync-templates')]
#[Description('Install or update the built-in invoice templates from shared/templates')]
class SyncTemplates extends Command
{
    public function handle(TemplateLibrary $library): int
    {
        $this->components->info($library->sync().' built-in templates are up to date.');

        return self::SUCCESS;
    }
}
