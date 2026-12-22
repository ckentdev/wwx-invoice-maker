<?php

namespace App\Support;

use App\Enums\AssetKind;
use App\Enums\CurrencyDisplay;
use App\Enums\DateFormat;
use App\Models\User;
use Illuminate\Validation\Rule;

/**
 * Validation shared by invoices and account settings: the allowed contact fields, the optional fields a user
 * may hide, and display formatting.
 */
final class InvoiceFields
{
    public const SENDER_KEYS = ['name', 'address', 'email', 'phone', 'tax_id', 'website', 'logo_asset_id'];

    public const RECIPIENT_KEYS = ['name', 'company', 'address', 'email', 'phone', 'tax_id'];

    /**
     * Optional fields that can be hidden from the invoice document.
     */
    public const HIDEABLE = [
        'title', 'due_date', 'reference_number', 'purchase_order_number', 'payment_terms', 'introduction', 'notes',
        'terms', 'payment_instructions', 'footer_text',
        'sender.logo', 'sender.email', 'sender.phone', 'sender.tax_id', 'sender.website',
        'recipient.company', 'recipient.email', 'recipient.phone', 'recipient.tax_id',
        'items.item_code', 'items.unit', 'items.discount', 'items.tax',
    ];

    public const MONEY_MAX = '999999999999';

    private function __construct() {}

    /**
     * A non-negative amount with up to four decimal places.
     *
     * @return list<string>
     */
    public static function amount(string $presence = 'required', string $max = self::MONEY_MAX): array
    {
        return [$presence, 'numeric', 'decimal:0,4', 'min:0', "max:{$max}"];
    }

    /**
     * @return array<string, mixed>
     */
    public static function senderRules(string $prefix, User $user, string $presence = 'required'): array
    {
        return [
            $prefix => [$presence, 'nullable', 'array:'.implode(',', self::SENDER_KEYS)],
            "{$prefix}.name" => ['nullable', 'string', 'max:255'],
            "{$prefix}.address" => ['nullable', 'string', 'max:1000'],
            "{$prefix}.email" => ['nullable', 'string', 'email', 'max:255'],
            "{$prefix}.phone" => ['nullable', 'string', 'max:50'],
            "{$prefix}.tax_id" => ['nullable', 'string', 'max:100'],
            "{$prefix}.website" => ['nullable', 'string', 'max:255'],
            "{$prefix}.logo_asset_id" => [
                'nullable',
                'integer',
                Rule::exists('assets', 'id')->where('user_id', $user->id)->where('kind', AssetKind::Logo->value),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function recipientRules(string $prefix, string $presence = 'required'): array
    {
        return [
            $prefix => [$presence, 'array:'.implode(',', self::RECIPIENT_KEYS)],
            "{$prefix}.name" => ['nullable', 'string', 'max:255'],
            "{$prefix}.company" => ['nullable', 'string', 'max:255'],
            "{$prefix}.address" => ['nullable', 'string', 'max:1000'],
            "{$prefix}.email" => ['nullable', 'string', 'email', 'max:255'],
            "{$prefix}.phone" => ['nullable', 'string', 'max:50'],
            "{$prefix}.tax_id" => ['nullable', 'string', 'max:100'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function formattingRules(string $prefix, string $presence = 'required'): array
    {
        return [
            $prefix => [$presence, 'nullable', 'array:locale,currency_display,thousands_separator,decimal_separator,date_format'],
            "{$prefix}.locale" => ['sometimes', 'string', 'regex:/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/', 'max:35'],
            "{$prefix}.currency_display" => ['sometimes', Rule::enum(CurrencyDisplay::class)],
            // "none" rather than "" because the framework turns empty strings into null (= locale default).
            "{$prefix}.thousands_separator" => ['sometimes', 'nullable', Rule::in([',', '.', ' ', "\u{00A0}", "'", 'none'])],
            "{$prefix}.decimal_separator" => ['sometimes', 'nullable', Rule::in(['.', ','])],
            "{$prefix}.date_format" => ['sometimes', Rule::enum(DateFormat::class)],
        ];
    }

    /**
     * @return list<string>
     */
    public static function currencyCodes(): array
    {
        return array_keys(config('invoices.currencies'));
    }
}
