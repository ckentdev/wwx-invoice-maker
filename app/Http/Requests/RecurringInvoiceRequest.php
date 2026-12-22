<?php

namespace App\Http\Requests;

use App\Enums\RecurrenceFrequency;
use App\Models\RecurringInvoiceRule;
use App\Support\InvoiceFields;
use Illuminate\Auth\Access\Response;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Create a recurring invoice (from one of the user's invoices) or change one. The schedule fields are required on
 * both; the invoice content can be adjusted with "invoice", re-copied from an invoice with source_invoice_id, the
 * recipient refreshed from the contact, or the design replaced by a template's.
 */
class RecurringInvoiceRequest extends FormRequest
{
    public function authorize(): Response|bool
    {
        $rule = $this->route('recurring_invoice');

        return $rule instanceof RecurringInvoiceRule ? Gate::inspect('update', $rule) : true;
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $creating = ! $this->route('recurring_invoice') instanceof RecurringInvoiceRule;
        $userId = $this->user()->id;

        return [
            'source_invoice_id' => [$creating ? 'required' : 'nullable', 'integer', Rule::exists('invoices', 'id')->where('user_id', $userId)->whereNull('deleted_at')],
            'name' => ['required', 'string', 'max:120'],
            ...self::scheduleRules(),
            'auto_send' => ['required', 'boolean'],
            'requires_approval' => ['sometimes', 'boolean'],
            'contact_id' => ['nullable', 'integer', Rule::exists('contacts', 'id')->where('user_id', $userId)->whereNull('deleted_at')],
            'refresh_recipient' => ['sometimes', 'boolean'],
            'template_id' => ['nullable', 'integer', InvoiceRequest::availableTemplate($userId)],
            'apply_template' => ['sometimes', 'boolean'],
            'invoice' => ['sometimes', 'array:currency,payment_terms,due_days,notes,recipient_details,items'],
            'invoice.currency' => ['sometimes', 'string', Rule::in(InvoiceFields::currencyCodes())],
            'invoice.payment_terms' => ['sometimes', 'nullable', 'string', 'max:255'],
            'invoice.due_days' => ['sometimes', 'nullable', 'integer', 'between:0,365'],
            'invoice.notes' => ['sometimes', 'nullable', 'string', 'max:10000'],
            ...InvoiceFields::recipientRules('invoice.recipient_details', 'sometimes'),
            'invoice.items' => ['sometimes', 'array', 'min:1', 'max:'.config('invoices.max_line_items')],
            'invoice.items.*' => ['array:item_code,description,quantity,unit,unit_price,discount_type,discount_value,tax_rate'],
            'invoice.items.*.item_code' => ['nullable', 'string', 'max:64'],
            'invoice.items.*.description' => ['required', 'string', 'max:2000'],
            'invoice.items.*.quantity' => InvoiceFields::amount('required', '1000000000'),
            'invoice.items.*.unit' => ['nullable', 'string', 'max:32'],
            'invoice.items.*.unit_price' => InvoiceFields::amount(),
            'invoice.items.*.discount_type' => ['nullable', 'in:percent,fixed'],
            'invoice.items.*.discount_value' => InvoiceFields::amount('nullable'),
            'invoice.items.*.tax_rate' => InvoiceFields::amount('nullable', '100'),
        ];
    }

    /**
     * The schedule fields, shared with the schedule preview.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public static function scheduleRules(): array
    {
        return [
            'recurrence_type' => ['required', Rule::enum(RecurrenceFrequency::class)],
            'recurrence_interval' => ['required_if:recurrence_type,custom', 'nullable', 'integer', 'between:1,365'],
            'unit' => ['required_if:recurrence_type,custom', 'nullable', 'in:day,week,month,year'],
            'time' => ['required', 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'],
            'day_of_month' => ['nullable', 'integer', 'between:1,31'],
            'timezone' => ['required', 'string', 'timezone:all'],
            'start_at' => ['required', 'date_format:Y-m-d'],
            'end_at' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start_at'],
            'end_after_count' => ['nullable', 'integer', 'between:1,1000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'time.regex' => 'Use a time such as 09:00.',
            'end_at.after_or_equal' => 'The end date cannot be before the start date.',
            'invoice.items.min' => 'Add at least one line item.',
            'invoice.items.*.description.required' => 'Each line item needs a description.',
        ];
    }
}
