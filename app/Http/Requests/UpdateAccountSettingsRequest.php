<?php

namespace App\Http\Requests;

use App\Enums\DuplicateDueDate;
use App\Enums\DuplicateInvoiceDate;
use App\Enums\TaxMode;
use App\Support\InvoiceFields;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateAccountSettingsRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'default_currency' => ['required', 'string', Rule::in(InvoiceFields::currencyCodes())],
            'default_decimal_places' => ['required', 'integer', 'between:0,4'],
            'default_tax_mode' => ['required', Rule::enum(TaxMode::class)],
            'default_tax_rate' => InvoiceFields::amount('required', '100'),
            'payment_terms_days' => ['required', 'integer', 'between:0,365'],
            'default_payment_terms' => ['nullable', 'string', 'max:255'],
            ...InvoiceFields::formattingRules('formatting'),
            ...InvoiceFields::senderRules('sender_details', $this->user(), 'present'),
            'default_notes' => ['nullable', 'string', 'max:10000'],
            'default_terms' => ['nullable', 'string', 'max:20000'],
            'default_payment_instructions' => ['nullable', 'string', 'max:10000'],
            'default_footer_text' => ['nullable', 'string', 'max:1000'],
            'duplicate_invoice_date' => ['required', Rule::enum(DuplicateInvoiceDate::class)],
            'duplicate_due_date' => ['required', Rule::enum(DuplicateDueDate::class)],
        ];
    }
}
