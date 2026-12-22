<?php

namespace App\Http\Requests;

use App\Enums\DiscountApplies;
use App\Enums\DiscountType;
use App\Enums\InvoiceStatus;
use App\Enums\TaxMode;
use App\Models\Invoice;
use App\Models\User;
use App\Support\InvoiceFields;
use App\Support\Layout\LayoutValidator;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Database\Query\Builder;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;
use Illuminate\Validation\Rules\Unique;
use Illuminate\Validation\Validator;

/**
 * The invoice payload shared by create and update. Totals and line amounts are not accepted: the server
 * calculates them.
 */
abstract class InvoiceRequest extends FormRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return self::rulesFor($this->user());
    }

    /**
     * The rules for an invoice's content, whether it arrives in a request or is stored elsewhere (a recurring
     * invoice's saved content is checked with these before each invoice is made from it).
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public static function rulesFor(User $user): array
    {
        return [
            'status' => ['sometimes', Rule::enum(InvoiceStatus::class)],
            'title' => ['nullable', 'string', 'max:255'],
            'invoice_date' => ['required', 'date_format:Y-m-d'],
            'due_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:invoice_date'],
            'currency' => ['required', 'string', Rule::in(InvoiceFields::currencyCodes())],
            'decimal_places' => ['required', 'integer', 'between:0,4'],
            'tax_mode' => ['required', Rule::enum(TaxMode::class)],
            'invoice_discount_type' => ['nullable', Rule::enum(DiscountType::class)],
            'invoice_discount_value' => InvoiceFields::amount('nullable'),
            'discount_applies' => ['sometimes', Rule::enum(DiscountApplies::class)],
            'extra_charges' => ['nullable', 'array', 'max:'.config('invoices.max_extra_charges')],
            'extra_charges.*' => ['array:label,amount,tax_rate'],
            'extra_charges.*.label' => ['required', 'string', 'max:100'],
            'extra_charges.*.amount' => InvoiceFields::amount(),
            'extra_charges.*.tax_rate' => InvoiceFields::amount('nullable', '100'),
            ...InvoiceFields::senderRules('sender_details', $user),
            ...InvoiceFields::recipientRules('recipient_details'),
            'name' => ['nullable', 'string', 'max:150'],
            'reference_number' => ['nullable', 'string', 'max:100'],
            'purchase_order_number' => ['nullable', 'string', 'max:100'],
            'payment_terms' => ['nullable', 'string', 'max:255'],
            'introduction' => ['nullable', 'string', 'max:10000'],
            'notes' => ['nullable', 'string', 'max:10000'],
            'terms' => ['nullable', 'string', 'max:20000'],
            'payment_instructions' => ['nullable', 'string', 'max:10000'],
            'footer_text' => ['nullable', 'string', 'max:1000'],
            ...InvoiceFields::formattingRules('formatting', 'sometimes'),
            'hidden_fields' => ['nullable', 'array'],
            'hidden_fields.*' => ['string', 'distinct', Rule::in(InvoiceFields::HIDEABLE)],
            'items' => ['present', 'array', 'max:'.config('invoices.max_line_items')],
            'items.*' => ['array:item_code,description,quantity,unit,unit_price,discount_type,discount_value,tax_rate'],
            'items.*.item_code' => ['nullable', 'string', 'max:64'],
            'items.*.description' => ['required', 'string', 'max:2000'],
            'items.*.quantity' => InvoiceFields::amount('required', '1000000000'),
            'items.*.unit' => ['nullable', 'string', 'max:32'],
            'items.*.unit_price' => InvoiceFields::amount(),
            'items.*.discount_type' => ['nullable', Rule::enum(DiscountType::class)],
            'items.*.discount_value' => InvoiceFields::amount('nullable'),
            'items.*.tax_rate' => InvoiceFields::amount('nullable', '100'),
            'layout_config' => ['sometimes', 'nullable', 'array'],
            'template_id' => ['sometimes', 'nullable', 'integer', self::availableTemplate($user->id)],
            // Any of the user's own contacts, including a deleted one an older invoice still points at.
            'contact_id' => ['sometimes', 'nullable', 'integer', Rule::exists('contacts', 'id')->where('user_id', $user->id)],
        ];
    }

    /**
     * Get the "after" validation callables for the request.
     *
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            fn (Validator $validator) => self::checkContent($validator, $this->all()),
        ];
    }

    /**
     * Checks beyond the rules: the layout against the shared spec, and percentage discounts of at most 100%.
     *
     * @param  array<string, mixed>  $input
     */
    public static function checkContent(Validator $validator, array $input): void
    {
        if (is_array($input['layout_config'] ?? null)) {
            LayoutValidator::addErrors($validator, 'layout_config', $input['layout_config']);
        }

        if (($input['invoice_discount_type'] ?? null) === DiscountType::Percent->value && (float) ($input['invoice_discount_value'] ?? 0) > 100) {
            $validator->errors()->add('invoice_discount_value', 'A percentage discount cannot be more than 100%.');
        }

        foreach ((array) ($input['items'] ?? []) as $index => $item) {
            if (is_array($item) && ($item['discount_type'] ?? null) === DiscountType::Percent->value && (float) ($item['discount_value'] ?? 0) > 100) {
                $validator->errors()->add("items.{$index}.discount_value", 'A percentage discount cannot be more than 100%.');
            }
        }
    }

    /**
     * Get custom messages for validator errors.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'invoice_number.unique' => 'This invoice number is already used by another invoice.',
            'due_date.after_or_equal' => 'The due date cannot be before the invoice date.',
            'items.*.description.required' => 'Each line item needs a description.',
            'sender_details.logo_asset_id.exists' => 'Upload the logo again.',
        ];
    }

    /**
     * Get custom attributes for validator errors.
     *
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'items.*.quantity' => 'quantity',
            'items.*.unit_price' => 'unit price',
            'items.*.tax_rate' => 'tax rate',
            'items.*.discount_value' => 'discount',
            'extra_charges.*.label' => 'charge name',
            'extra_charges.*.amount' => 'charge amount',
            'sender_details.email' => 'sender email',
            'recipient_details.email' => 'client email',
        ];
    }

    /**
     * A built-in template or one of the user's own.
     */
    public static function availableTemplate(int $userId): Exists
    {
        return Rule::exists('invoice_templates', 'id')->where(fn (Builder $query) => $query->where('is_system', true)->orWhere('user_id', $userId));
    }

    /**
     * Invoice numbers are unique per user, counting deleted invoices, which keep their number.
     */
    protected function uniqueNumber(?Invoice $ignore = null): Unique
    {
        $rule = Rule::unique('invoices', 'invoice_number')->where('user_id', $this->user()->id);

        return $ignore ? $rule->ignore($ignore) : $rule;
    }
}
