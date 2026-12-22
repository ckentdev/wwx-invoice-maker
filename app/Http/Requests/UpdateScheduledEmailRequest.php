<?php

namespace App\Http\Requests;

use App\Models\InvoiceEmailDelivery;
use Carbon\CarbonImmutable;
use Illuminate\Auth\Access\Response;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Validator;

/**
 * Change a scheduled email before it is sent: recipients, wording, attachment and time.
 */
class UpdateScheduledEmailRequest extends FormRequest
{
    public function authorize(): Response
    {
        /** @var InvoiceEmailDelivery $delivery */
        $delivery = $this->route('delivery');

        return Gate::inspect('update', $delivery);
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
            'send_at' => ScheduleInvoiceEmailRequest::sendAtRules(),
        ];
    }

    public function sendAt(): CarbonImmutable
    {
        return CarbonImmutable::parse($this->validated('send_at'))->utc()->startOfMinute();
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['to' => 'recipient', 'cc.*' => 'CC address', 'bcc.*' => 'BCC address'];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ['send_at.after' => 'Choose a time in the future.', 'send_at.before' => 'Choose a time within the next year.'];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [fn (Validator $validator) => EmailTemplateRequest::checkPlaceholders($validator, $this->only(['subject', 'body']))];
    }
}
