<?php

namespace App\Http\Requests;

use App\Models\Invoice;
use Illuminate\Auth\Access\Response;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Email an invoice. The subject and message may use the email placeholders; they are filled from the saved
 * invoice when the email is queued.
 */
class SendInvoiceEmailRequest extends FormRequest
{
    public function authorize(): Response
    {
        /** @var Invoice $invoice */
        $invoice = $this->route('invoice');

        return Gate::inspect('view', $invoice);
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'to' => ['required', 'string', 'email', 'max:255'],
            'cc' => ['nullable', 'array', 'max:5'],
            'cc.*' => ['string', 'email', 'max:255'],
            'bcc' => ['nullable', 'array', 'max:5'],
            'bcc.*' => ['string', 'email', 'max:255'],
            'subject' => ['required', 'string', 'max:255'],
            'body' => ['required', 'string', 'max:10000'],
            'attach_pdf' => ['required', 'boolean'],
            'template_id' => ['nullable', 'integer', Rule::exists('invoice_email_templates', 'id')->where('user_id', $this->user()->id)],
            'idempotency_key' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{8,64}$/'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['to' => 'recipient', 'cc.*' => 'CC address', 'bcc.*' => 'BCC address'];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [fn (Validator $validator) => EmailTemplateRequest::checkPlaceholders($validator, $this->only(['subject', 'body']))];
    }
}
