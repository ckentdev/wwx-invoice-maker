<?php

namespace App\Support\Layout;

use App\Support\SharedFiles;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * The built-in templates shipped in shared/templates/*.json. sync() makes the database rows match the files, so a
 * deploy that changes a built-in design updates it everywhere; custom templates are never touched.
 */
class TemplateLibrary
{
    /**
     * @return list<array{key: string, name: string, description: string, order: int, layout: array<string, mixed>}>
     */
    public function all(): array
    {
        $templates = [];
        foreach (glob(SharedFiles::path('templates/*.json')) ?: [] as $file) {
            $templates[] = json_decode((string) file_get_contents($file), true, flags: JSON_THROW_ON_ERROR);
        }
        usort($templates, fn (array $a, array $b): int => $a['order'] <=> $b['order']);

        return $templates;
    }

    /**
     * @return array<string, mixed>|null
     */
    public function layout(string $key): ?array
    {
        foreach ($this->all() as $template) {
            if ($template['key'] === $key) {
                return $template['layout'];
            }
        }

        return null;
    }

    /**
     * Insert or update the built-in rows from the files. Refuses invalid layouts.
     */
    public function sync(): int
    {
        $templates = $this->all();
        foreach ($templates as $template) {
            $errors = (new LayoutValidator)->errors($template['layout']);
            if ($errors !== []) {
                throw new RuntimeException("Built-in template [{$template['key']}] is invalid: ".json_encode($errors));
            }

            $values = [
                'user_id' => null,
                'name' => $template['name'],
                'description' => $template['description'],
                'layout_config' => json_encode($template['layout'], JSON_THROW_ON_ERROR),
                'is_system' => true,
                'sort_order' => $template['order'],
                'updated_at' => now(),
            ];
            $rows = DB::table('invoice_templates')->where('system_key', $template['key']);

            if ($rows->exists()) {
                $rows->update($values);
            } else {
                DB::table('invoice_templates')->insert([...$values, 'system_key' => $template['key'], 'created_at' => now()]);
            }
        }

        return count($templates);
    }
}
