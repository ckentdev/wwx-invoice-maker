<?php

namespace App\Http\Requests;

use App\Enums\InvoiceStatus;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Validation\Rule;

class StoreInvoiceRequest extends InvoiceRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request. Leave invoice_number empty to have one allocated.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'invoice_number' => ['nullable', 'string', 'max:64', 'regex:/^\S(.*\S)?$/', $this->uniqueNumber()],
            // A new invoice starts as a draft or final; it becomes sent by being emailed.
            'status' => ['sometimes', Rule::in([InvoiceStatus::Draft->value, InvoiceStatus::Finalized->value])],
        ];
    }
}
