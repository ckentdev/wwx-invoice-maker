<?php

namespace Tests\Feature\Support\Layout;

use App\Support\Layout\LayoutSpec;
use App\Support\Layout\LayoutValidator;
use Closure;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class LayoutValidatorTest extends TestCase
{
    public function test_the_shared_default_layout_is_valid(): void
    {
        $this->assertSame([], (new LayoutValidator)->errors(LayoutSpec::defaultLayout()));
    }

    public function test_a_landscape_letter_page_with_wider_elements_is_valid(): void
    {
        $layout = LayoutSpec::defaultLayout();
        $layout['page']['size'] = 'Letter';
        $layout['page']['orientation'] = 'landscape';
        $layout['header']['elements'][0]['w'] = 240;

        $this->assertSame([], (new LayoutValidator)->errors($layout));
    }

    public function test_a_table_column_arrangement_and_merged_price_column_are_valid(): void
    {
        $layout = LayoutSpec::defaultLayout();
        $layout['body']['blocks'][self::tableAt($layout)]['props']['columnOrder'] = ['amount', 'code', 'description', 'quantity', 'unit', 'unit_price', 'discount', 'tax'];
        $layout['body']['blocks'][self::tableAt($layout)]['props']['hiddenColumns'] = ['amount', 'tax'];
        $layout['body']['blocks'][self::tableAt($layout)]['props']['mergePriceQuantity'] = true;
        $layout['body']['blocks'][self::tableAt($layout)]['props']['showTotalExcl'] = true;
        $layout['body']['blocks'][self::tableAt($layout)]['props']['labelTotalExcl'] = 'Net';
        $layout['body']['blocks'][self::tableAt($layout)]['props']['labelPriceQuantity'] = 'Rate';

        $this->assertSame([], (new LayoutValidator)->errors($layout));
    }

    /**
     * @param  array<string, mixed>  $layout
     */
    private static function tableAt(array $layout): int
    {
        return (int) array_search('line_items', array_column($layout['body']['blocks'], 'type'), true);
    }

    /**
     * Each case breaks one rule and names the path that must be reported.
     *
     * @return array<string, array{Closure(array<string, mixed>): array<string, mixed>, string}>
     */
    public static function invalidLayouts(): array
    {
        return [
            'not an object' => [fn (): array => ['a', 'b'], 'layout'],
            'unknown top-level key' => [fn (array $l): array => [...$l, 'script' => 'x'], 'layout'],
            'unsupported version' => [fn (array $l): array => [...$l, 'version' => 2], 'version'],
            'unknown page size' => [fn (array $l): array => self::set($l, 'page.size', 'A3'), 'page.size'],
            'margin out of range' => [fn (array $l): array => self::set($l, 'page.margins.left', 90), 'page.margins.left'],
            'margin as a string' => [fn (array $l): array => self::set($l, 'page.margins.top', '10'), 'page.margins.top'],
            'font outside the list' => [fn (array $l): array => self::set($l, 'theme.fontFamily', 'Comic Sans'), 'theme.fontFamily'],
            'css in a color' => [fn (array $l): array => self::set($l, 'theme.textColor', 'red;background:url(x)'), 'theme.textColor'],
            'element past the right margin' => [fn (array $l): array => self::set($l, 'header.elements.0.x', 150), 'header.elements.0.x'],
            'element below the header' => [fn (array $l): array => self::set($l, 'header.elements.0.y', 70), 'header.elements.0.y'],
            'element type not allowed in the header' => [fn (array $l): array => self::set($l, 'header.elements.0.type', 'line_items'), 'header.elements.0.type'],
            'second logo' => [fn (array $l): array => self::set($l, 'header.elements.1.type', 'logo'), 'header.elements.1.type'],
            'duplicate id' => [fn (array $l): array => self::set($l, 'body.blocks.0.id', 'logo'), 'body.blocks.0.id'],
            'unknown style key' => [fn (array $l): array => self::set($l, 'header.elements.0.style', ['position' => 'fixed']), 'header.elements.0.style'],
            'font size too big' => [fn (array $l): array => self::set($l, 'header.elements.1.style.fontSize', 200), 'header.elements.1.style.fontSize'],
            'unknown prop' => [fn (array $l): array => self::set($l, 'body.blocks.1.props', ['html' => '<b>x</b>']), 'body.blocks.1.props'],
            'text too long' => [fn (array $l): array => self::set($l, 'body.blocks.3.props.label', str_repeat('x', 61)), 'body.blocks.3.props.label'],
            'column order missing a column' => [fn (array $l): array => self::set($l, 'body.blocks.'.self::tableAt($l).'.props.columnOrder', ['code', 'description', 'quantity', 'unit', 'unit_price', 'discount', 'tax']), 'body.blocks.1.props.columnOrder'],
            'column order repeating a column' => [fn (array $l): array => self::set($l, 'body.blocks.'.self::tableAt($l).'.props.columnOrder', ['code', 'code', 'quantity', 'unit', 'unit_price', 'discount', 'tax', 'amount']), 'body.blocks.1.props.columnOrder'],
            'column order with an unknown column' => [fn (array $l): array => self::set($l, 'body.blocks.'.self::tableAt($l).'.props.columnOrder', ['code', 'description', 'quantity', 'unit', 'unit_price', 'discount', 'tax', '<b>']), 'body.blocks.1.props.columnOrder'],
            'hidden columns with an unknown column' => [fn (array $l): array => self::set($l, 'body.blocks.1.props.hiddenColumns', ['amount', '<b>']), 'body.blocks.1.props.hiddenColumns'],
            'hidden columns repeating a column' => [fn (array $l): array => self::set($l, 'body.blocks.1.props.hiddenColumns', ['amount', 'amount']), 'body.blocks.1.props.hiddenColumns'],
            'merge flag as text' => [fn (array $l): array => self::set($l, 'body.blocks.'.self::tableAt($l).'.props.mergePriceQuantity', 'yes'), 'body.blocks.1.props.mergePriceQuantity'],
            'placed coordinates on a body block' => [fn (array $l): array => self::set($l, 'body.blocks.0.x', 1), 'body.blocks.0'],
            'header too tall for the page' => [fn (array $l): array => self::set(self::set($l, 'page.orientation', 'landscape'), 'header.height', 190), 'header.height'],
        ];
    }

    /**
     * @param  Closure(array<string, mixed>): array<string, mixed>  $break
     */
    #[DataProvider('invalidLayouts')]
    public function test_reports_the_broken_rule_at_its_path(Closure $break, string $path): void
    {
        $errors = (new LayoutValidator)->errors($break(LayoutSpec::defaultLayout()));

        $this->assertArrayHasKey($path, $errors, 'Got: '.json_encode($errors));
    }

    /**
     * @param  array<string, mixed>  $layout
     * @return array<string, mixed>
     */
    private static function set(array $layout, string $path, mixed $value): array
    {
        data_set($layout, $path, $value);

        return $layout;
    }
}
