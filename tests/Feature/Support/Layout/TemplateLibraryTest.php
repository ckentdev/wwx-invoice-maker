<?php

namespace Tests\Feature\Support\Layout;

use App\Models\InvoiceTemplate;
use App\Support\Layout\LayoutValidator;
use App\Support\Layout\TemplateLibrary;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TemplateLibraryTest extends TestCase
{
    use RefreshDatabase;

    public function test_ships_six_valid_built_in_templates(): void
    {
        $templates = app(TemplateLibrary::class)->all();

        $this->assertSame(['Minimal Professional', 'Modern Business', 'Corporate', 'Elegant', 'Compact', 'Creative', 'Receipt'], array_column($templates, 'name'));
        foreach ($templates as $template) {
            $this->assertSame([], (new LayoutValidator)->errors($template['layout']), "{$template['name']} must be a valid layout.");
        }
    }

    public function test_sync_installs_them_once_and_updates_them_in_place(): void
    {
        $library = app(TemplateLibrary::class);
        $library->sync();
        $ids = InvoiceTemplate::where('is_system', true)->orderBy('id')->pluck('id')->all();

        InvoiceTemplate::where('system_key', 'compact')->update(['name' => 'Renamed in the database']);
        $library->sync();

        $this->assertSame($ids, InvoiceTemplate::where('is_system', true)->orderBy('id')->pluck('id')->all());
        $this->assertSame('Compact', InvoiceTemplate::where('system_key', 'compact')->value('name'));
        $this->assertSame(7, InvoiceTemplate::whereNull('user_id')->count());
    }
}
