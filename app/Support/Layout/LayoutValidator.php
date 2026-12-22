<?php

namespace App\Support\Layout;

use Illuminate\Validation\Validator;

/**
 * Checks a layout_config against the shared layout spec. Every key, element type, font, style property and prop
 * is allow-listed and every value is type- and range-checked, so a layout can never smuggle markup or CSS into
 * the renderer. Freely placed elements must sit inside their band and the page's printable width.
 */
class LayoutValidator
{
    private const HEX = '/^#[0-9A-Fa-f]{6}$/';

    private const ID = '/^[a-z0-9_-]{1,40}$/';

    private const STYLE_KEYS = ['fontFamily', 'fontSize', 'fontWeight', 'color', 'align', 'background', 'padding', 'border', 'borderColor', 'uppercase'];

    /** @var array<string, string> */
    private array $errors = [];

    /** @var array<string, true> */
    private array $ids = [];

    /** @var array<string, true> */
    private array $singleTypes = [];

    /**
     * Add each problem to a validator under its own path, e.g. layout_config.header.elements.0.x.
     */
    public static function addErrors(Validator $validator, string $attribute, mixed $layout): void
    {
        foreach (array_slice((new self)->errors($layout), 0, 20, true) as $path => $message) {
            $validator->errors()->add($path === 'layout' ? $attribute : "{$attribute}.{$path}", $message);
        }
    }

    /**
     * Problems found, keyed by the path of the offending value (empty when the layout is valid).
     *
     * @return array<string, string>
     */
    public function errors(mixed $layout): array
    {
        $this->errors = [];
        $this->ids = [];
        $this->singleTypes = [];

        if (! $this->isMap($layout, '', ['version', 'page', 'theme', 'header', 'body', 'footer'])) {
            return $this->errors;
        }

        if ($layout['version'] !== LayoutSpec::spec()['version']) {
            $this->fail('version', 'Unsupported layout version.');
        }

        $contentWidth = $this->page($layout['page']);
        $this->theme($layout['theme']);
        $this->freeRegion('header', $layout['header'], $contentWidth);
        $this->freeRegion('footer', $layout['footer'], $contentWidth);
        $this->body($layout['body']);

        if ($this->errors === [] && $contentWidth !== null) {
            [, $height] = LayoutSpec::pageDimensions($layout['page']['size'], $layout['page']['orientation']);
            $margins = $layout['page']['margins'];
            $bodySpace = $height - $margins['top'] - $margins['bottom'] - $layout['header']['height'] - $layout['footer']['height'];
            if ($bodySpace < 40) {
                $this->fail('header.height', 'The header, footer and margins leave too little room for the invoice body.');
            }
        }

        return $this->errors;
    }

    private function page(mixed $page): ?float
    {
        $spec = LayoutSpec::spec();
        if (! $this->isMap($page, 'page', ['size', 'orientation', 'margins', 'pageNumbers'])) {
            return null;
        }

        $valid = true;
        if (! is_string($page['size']) || ! array_key_exists($page['size'], $spec['pageSizes'])) {
            $this->fail('page.size', 'Choose A4 or US Letter.');
            $valid = false;
        }
        if (! in_array($page['orientation'], ['portrait', 'landscape'], true)) {
            $this->fail('page.orientation', 'Choose portrait or landscape.');
            $valid = false;
        }
        if (! is_bool($page['pageNumbers'])) {
            $this->fail('page.pageNumbers', 'Must be true or false.');
        }
        if ($this->isMap($page['margins'], 'page.margins', ['top', 'right', 'bottom', 'left'])) {
            foreach (['top', 'right', 'bottom', 'left'] as $side) {
                $valid = $this->number($page['margins'][$side], "page.margins.{$side}", $spec['limits']['margin']) && $valid;
            }
        } else {
            $valid = false;
        }

        if (! $valid) {
            return null;
        }

        [$width] = LayoutSpec::pageDimensions($page['size'], $page['orientation']);
        $contentWidth = $width - $page['margins']['left'] - $page['margins']['right'];
        if ($contentWidth < 50) {
            $this->fail('page.margins', 'The margins leave too little room on the page.');

            return null;
        }

        return $contentWidth;
    }

    private function theme(mixed $theme): void
    {
        $spec = LayoutSpec::spec();
        if (! $this->isMap($theme, 'theme', ['fontFamily', 'baseSize', 'textColor', 'accentColor'])) {
            return;
        }

        if (! in_array($theme['fontFamily'], $spec['fonts'], true)) {
            $this->fail('theme.fontFamily', 'Choose one of the available fonts.');
        }
        $this->number($theme['baseSize'], 'theme.baseSize', $spec['limits']['baseSize']);
        $this->color($theme['textColor'], 'theme.textColor', false);
        $this->color($theme['accentColor'], 'theme.accentColor', false);
    }

    private function freeRegion(string $region, mixed $value, ?float $contentWidth): void
    {
        $spec = LayoutSpec::spec();
        $regionSpec = $spec['regions'][$region];
        if (! $this->isMap($value, $region, ['height', 'elements'])) {
            return;
        }

        $heightValid = $this->number($value['height'], "{$region}.height", [$regionSpec['minHeight'], $regionSpec['maxHeight']]);
        if (! is_array($value['elements']) || ! array_is_list($value['elements'])) {
            $this->fail("{$region}.elements", 'Must be a list.');

            return;
        }
        if (count($value['elements']) > $spec['limits']['maxFreeElements']) {
            $this->fail("{$region}.elements", 'Too many elements.');

            return;
        }

        foreach ($value['elements'] as $index => $element) {
            $path = "{$region}.elements.{$index}";
            if (! $this->element($element, $path, $regionSpec['types'], true)) {
                continue;
            }

            $min = $spec['limits']['minElementSize'];
            $box = true;
            foreach (['x' => 0, 'y' => 0, 'w' => $min, 'h' => $min] as $key => $lowest) {
                $box = $this->number($element[$key], "{$path}.{$key}", [$lowest, 1000]) && $box;
            }

            $epsilon = 0.01;
            if ($box && $contentWidth !== null && $contentWidth + $epsilon < $element['x'] + $element['w']) {
                $this->fail("{$path}.x", "“{$this->label($element)}” extends past the right margin.");
            }
            if ($box && $heightValid && $element['y'] + $element['h'] > $value['height'] + $epsilon) {
                $this->fail("{$path}.y", "“{$this->label($element)}” extends below the {$region}.");
            }
        }
    }

    private function body(mixed $body): void
    {
        $spec = LayoutSpec::spec();
        if (! $this->isMap($body, 'body', ['blocks'])) {
            return;
        }
        if (! is_array($body['blocks']) || ! array_is_list($body['blocks']) || count($body['blocks']) > $spec['limits']['maxBlocks']) {
            $this->fail('body.blocks', 'Must be a list of up to '.$spec['limits']['maxBlocks'].' blocks.');

            return;
        }

        foreach ($body['blocks'] as $index => $block) {
            $this->element($block, "body.blocks.{$index}", $spec['regions']['body']['types'], false);
        }
    }

    /**
     * @param  list<string>  $types
     */
    private function element(mixed $element, string $path, array $types, bool $placed): bool
    {
        $keys = $placed ? ['id', 'type', 'x', 'y', 'w', 'h', 'visible', 'style', 'props'] : ['id', 'type', 'visible', 'style', 'props'];
        if (! $this->isMap($element, $path, $keys)) {
            return false;
        }

        $spec = LayoutSpec::spec();
        $valid = true;

        if (! is_string($element['id']) || ! preg_match(self::ID, $element['id'])) {
            $this->fail("{$path}.id", 'Element ids use lowercase letters, digits, - and _.');
            $valid = false;
        } elseif (isset($this->ids[$element['id']])) {
            $this->fail("{$path}.id", "The id “{$element['id']}” is used twice.");
            $valid = false;
        } else {
            $this->ids[$element['id']] = true;
        }

        if (! is_string($element['type']) || ! in_array($element['type'], $types, true)) {
            $this->fail("{$path}.type", 'This element cannot be placed here.');

            return false;
        }
        if (! in_array($element['type'], $spec['repeatable'], true)) {
            if (isset($this->singleTypes[$element['type']])) {
                $this->fail("{$path}.type", "Only one “{$spec['types'][$element['type']]['label']}” element is allowed.");
                $valid = false;
            }
            $this->singleTypes[$element['type']] = true;
        }

        if (! is_bool($element['visible'])) {
            $this->fail("{$path}.visible", 'Must be true or false.');
            $valid = false;
        }

        return $this->style($element['style'], "{$path}.style")
            && $this->props($element['props'], "{$path}.props", $spec['types'][$element['type']]['props'])
            && $valid;
    }

    private function style(mixed $style, string $path): bool
    {
        $spec = LayoutSpec::spec();
        if (! $this->isMap($style, $path, self::STYLE_KEYS, partial: true)) {
            return false;
        }

        $valid = true;
        foreach ($style as $key => $value) {
            $at = "{$path}.{$key}";
            $valid = match ($key) {
                'fontFamily' => $value === null || in_array($value, $spec['fonts'], true) || $this->fail($at, 'Choose one of the available fonts.'),
                'fontSize' => $value === null || $this->number($value, $at, $spec['limits']['fontSize']),
                'fontWeight' => $value === null || in_array($value, $spec['fontWeights'], true) || $this->fail($at, 'Choose a font weight.'),
                'align' => $value === null || in_array($value, $spec['aligns'], true) || $this->fail($at, 'Choose left, center or right.'),
                'padding' => $value === null || $this->number($value, $at, $spec['limits']['padding']),
                'border' => $value === null || in_array($value, $spec['borders'], true) || $this->fail($at, 'Choose a border.'),
                'uppercase' => is_bool($value) || $this->fail($at, 'Must be true or false.'),
                default => $this->color($value, $at, true),
            } && $valid;
        }

        return $valid;
    }

    /**
     * @param  array<string, string>  $allowed  prop name => value kind
     */
    private function props(mixed $props, string $path, array $allowed): bool
    {
        $spec = LayoutSpec::spec();
        if (! $this->isMap($props, $path, array_keys($allowed), partial: true)) {
            return false;
        }

        $valid = true;
        foreach ($props as $key => $value) {
            $at = "{$path}.{$key}";
            $valid = match ($allowed[$key]) {
                'align' => in_array($value, $spec['aligns'], true) || $this->fail($at, 'Choose left, center or right.'),
                'boolean' => is_bool($value) || $this->fail($at, 'Must be true or false.'),
                'label' => $this->string($value, $at, $spec['limits']['labelLength']),
                'text' => $this->string($value, $at, $spec['limits']['textLength']),
                'thickness' => $this->number($value, $at, $spec['limits']['thickness']),
                'color' => $this->color($value, $at, true),
                'pageFormat' => in_array($value, $spec['pageFormats'], true) || $this->fail($at, 'Choose a page number format.'),
                'columnOrder' => $this->columnOrder($value, $at),
                'columnList' => $this->columnList($value, $at),
            } && $valid;
        }

        return $valid;
    }

    /**
     * A set of table columns (e.g. the hidden ones): known ids, each at most once.
     */
    private function columnList(mixed $value, string $path): bool
    {
        $known = array_column(LayoutSpec::spec()['tableColumns'], 'id');
        if (! is_array($value) || ! array_is_list($value) || array_diff($value, $known) !== [] || count(array_unique($value)) !== count($value)) {
            return $this->fail($path, 'List table columns by name, each at most once.');
        }

        return true;
    }

    /**
     * The table columns in print order: each known column at most once, and every always-present column. Optional
     * columns (those switched on by a prop) may be left out, so layouts saved before they existed stay valid.
     */
    private function columnOrder(mixed $value, string $path): bool
    {
        $columns = LayoutSpec::spec()['tableColumns'];
        $known = array_column($columns, 'id');
        $required = array_column(array_filter($columns, fn (array $column): bool => ! isset($column['enabledBy'])), 'id');
        if (! is_array($value) || ! array_is_list($value) || array_diff($value, $known) !== [] || count(array_unique($value)) !== count($value) || array_diff($required, $value) !== []) {
            return $this->fail($path, 'List each table column once, including all the standard columns.');
        }

        return true;
    }

    /**
     * An associative array with exactly (or, when partial, at most) the given keys.
     *
     * @param  list<string>  $keys
     */
    private function isMap(mixed $value, string $path, array $keys, bool $partial = false): bool
    {
        $label = $path === '' ? 'The layout' : $path;
        if (! is_array($value) || ($value !== [] && array_is_list($value))) {
            $this->fail($path, "{$label} must be an object.");

            return false;
        }

        $unknown = array_diff(array_keys($value), $keys);
        if ($unknown !== []) {
            $this->fail($path, "{$label} has unknown keys: ".implode(', ', $unknown).'.');

            return false;
        }

        $missing = $partial ? [] : array_diff($keys, array_keys($value));
        if ($missing !== []) {
            $this->fail($path, "{$label} is missing: ".implode(', ', $missing).'.');

            return false;
        }

        return true;
    }

    /**
     * @param  array{int|float, int|float}  $range
     */
    private function number(mixed $value, string $path, array $range): bool
    {
        if ((! is_int($value) && ! is_float($value)) || ! is_finite((float) $value)) {
            return $this->fail($path, 'Must be a number.');
        }
        if ($value < $range[0] || $value > $range[1]) {
            return $this->fail($path, "Must be between {$range[0]} and {$range[1]}.");
        }

        return true;
    }

    private function color(mixed $value, string $path, bool $nullable): bool
    {
        if ($nullable && $value === null) {
            return true;
        }

        return (is_string($value) && preg_match(self::HEX, $value) === 1) || $this->fail($path, 'Use a color such as #4F46E5.');
    }

    /**
     * Empty text arrives as null (the framework converts empty strings), so null counts as empty.
     */
    private function string(mixed $value, string $path, int $max): bool
    {
        if ($value === null) {
            return true;
        }

        return (is_string($value) && mb_strlen($value) <= $max) || $this->fail($path, "Use text of up to {$max} characters.");
    }

    /**
     * @param  array<string, mixed>  $element
     */
    private function label(array $element): string
    {
        return LayoutSpec::spec()['types'][$element['type']]['label'] ?? $element['type'];
    }

    private function fail(string $path, string $message): false
    {
        $this->errors[$path === '' ? 'layout' : $path] ??= $message;

        return false;
    }
}
