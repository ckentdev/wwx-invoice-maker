<?php

namespace Database\Seeders;

use App\Support\Layout\TemplateLibrary;
use Illuminate\Database\Seeder;

class SystemTemplateSeeder extends Seeder
{
    /**
     * Install the built-in invoice templates (same as `php artisan app:sync-templates`).
     */
    public function run(TemplateLibrary $library): void
    {
        $library->sync();
    }
}
