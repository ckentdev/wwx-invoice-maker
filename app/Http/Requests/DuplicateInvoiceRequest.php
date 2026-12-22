<?php

namespace App\Http\Requests;

use Illuminate\Auth\Access\Response;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class DuplicateInvoiceRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request. Another user's invoice answers 404.
     */
    public function authorize(): Response
    {
        return Gate::inspect('view', $this->route('invoice'));
    }

    /**
     * Get the validation rules that apply to the request. Leave invoice_number empty for the next automatic number;
     * today is the user's local date, used when duplicates are dated today.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'invoice_number' => ['nullable', 'string', 'max:64', 'regex:/^\S(.*\S)?$/', Rule::unique('invoices', 'invoice_number')->where('user_id', $this->user()->id)],
            'today' => ['sometimes', 'date_format:Y-m-d'],
        ];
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
        ];
    }
}
