<?php

namespace App\Http\Requests;

use App\Enums\InvoiceStatus;
use App\Models\Invoice;
use Illuminate\Auth\Access\Response;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Validator;

class UpdateInvoiceRequest extends InvoiceRequest
{
    /**
     * Determine if the user is authorized to make this request. Returning the policy's response keeps its
     * 404 for another user's invoice.
     */
    public function authorize(): Response
    {
        return Gate::inspect('update', $this->route('invoice'));
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'invoice_number' => ['required', 'string', 'max:64', 'regex:/^\S(.*\S)?$/', $this->uniqueNumber($this->route('invoice'))],
            'lock_version' => ['required', 'integer', 'min:1'],
        ];
    }

    /**
     * Status changes follow InvoiceStatus::canBecome. A sent or scheduled invoice arriving as draft or finalized is an
     * editor that has not seen the email yet; the writer keeps the newer status, so that is not an error.
     *
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            ...parent::after(),
            function (Validator $validator): void {
                $invoice = $this->route('invoice');
                $next = InvoiceStatus::tryFrom((string) $this->input('status'));
                if (! $invoice instanceof Invoice || $next === null || $validator->errors()->has('status')) {
                    return;
                }
                if (! $invoice->status->supersedes($next) && ! $invoice->status->canBecome($next)) {
                    $validator->errors()->add('status', "A {$invoice->status->value} invoice cannot be marked {$next->value}.");
                }
            },
        ];
    }
}
