<?php

namespace App\Services\Pdf;

/**
 * Inline CSS for layout elements, mirroring web/src/features/designer/render.tsx so the PDF matches the editor.
 * Every input was allow-listed by LayoutValidator (fonts, hex colours, enums and numbers), and Blade escapes the
 * result again when it is written into a style attribute.
 */
final class LayoutCss
{
    public const BLOCK_GAP = 4;

    private const BORDER_MM = 0.3;

    private const SERIF = ['Source Serif 4', 'Lora', 'Merriweather', 'Playfair Display'];

    private const MONO = ['Roboto Mono'];

    private function __construct() {}

    public static function fontStack(string $family): string
    {
        $generic = in_array($family, self::SERIF, true) ? 'Georgia, serif' : (in_array($family, self::MONO, true) ? 'monospace' : 'sans-serif');

        return "'{$family}', {$generic}";
    }

    /**
     * @param  array<string, mixed>  $style
     */
    public static function text(array $style): string
    {
        return self::join([
            'font-family' => isset($style['fontFamily']) ? self::fontStack($style['fontFamily']) : null,
            'font-size' => isset($style['fontSize']) ? self::number($style['fontSize']).'pt' : null,
            'font-weight' => $style['fontWeight'] ?? null,
            'color' => $style['color'] ?? null,
            'text-align' => $style['align'] ?? null,
            'text-transform' => ! empty($style['uppercase']) ? 'uppercase' : null,
        ]);
    }

    /**
     * @param  array<string, mixed>  $style
     */
    public static function box(array $style): string
    {
        $border = self::BORDER_MM.'mm solid '.($style['borderColor'] ?? '#D1D5DB');
        $sides = $style['border'] ?? 'none';

        return self::join([
            'background' => $style['background'] ?? null,
            'padding' => isset($style['padding']) && $style['padding'] > 0 ? self::number($style['padding']).'mm' : null,
            'border-top' => in_array($sides, ['all', 'top'], true) ? $border : null,
            'border-bottom' => in_array($sides, ['all', 'bottom'], true) ? $border : null,
            'border-left' => $sides === 'all' ? $border : null,
            'border-right' => $sides === 'all' ? $border : null,
        ]);
    }

    /**
     * @param  array<string, mixed>  $element
     */
    public static function freeElement(array $element): string
    {
        return self::join([
            'left' => self::number($element['x']).'mm',
            'top' => self::number($element['y']).'mm',
            'width' => self::number($element['w']).'mm',
            'height' => self::number($element['h']).'mm',
        ]).self::text($element['style']).self::box($element['style']);
    }

    /**
     * @param  array<string, mixed>  $theme
     */
    public static function document(array $theme): string
    {
        return self::join([
            'font-family' => self::fontStack($theme['fontFamily']),
            'font-size' => self::number($theme['baseSize']).'pt',
            'color' => $theme['textColor'],
        ]);
    }

    public static function number(int|float $value): string
    {
        return rtrim(rtrim(number_format((float) $value, 3, '.', ''), '0'), '.');
    }

    /**
     * @param  array<string, string|int|float|null>  $declarations
     */
    private static function join(array $declarations): string
    {
        $css = '';
        foreach ($declarations as $property => $value) {
            if ($value !== null && $value !== '') {
                $css .= "{$property}:{$value};";
            }
        }

        return $css;
    }
}
