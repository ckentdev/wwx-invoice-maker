<?php

namespace App\Http\Requests;

use App\Enums\EmailProvider;
use App\Enums\SmtpEncryption;
use App\Services\Email\SmtpHostGuard;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Save how invoice emails are sent. The SMTP password is write-only: leave it out to keep the saved one, or send
 * clear_password to remove it.
 */
class UpdateEmailSettingsRequest extends FormRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $smtp = Rule::requiredIf(fn (): bool => $this->input('provider') === EmailProvider::Smtp->value);

        return [
            'provider' => ['required', Rule::enum(EmailProvider::class)],
            'from_name' => ['nullable', 'string', 'max:100'],
            'from_email' => [$smtp, 'nullable', 'string', 'email', 'max:255'],
            'reply_to' => ['nullable', 'string', 'email', 'max:255'],
            'smtp_host' => [$smtp, 'nullable', 'string', 'max:255'],
            'smtp_port' => [$smtp, 'nullable', 'integer', Rule::in(config('invoices.email.smtp_ports'))],
            'smtp_encryption' => [$smtp, 'nullable', Rule::enum(SmtpEncryption::class)],
            'smtp_username' => ['nullable', 'string', 'max:255'],
            'smtp_password' => ['nullable', 'string', 'max:500'],
            'clear_password' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'smtp_port.in' => 'Use one of the usual mail ports: '.implode(', ', config('invoices.email.smtp_ports')).'.',
        ];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($this->input('provider') !== EmailProvider::Smtp->value || $validator->errors()->hasAny(['smtp_host', 'smtp_port'])) {
                    return;
                }
                $problem = app(SmtpHostGuard::class)->problem((string) $this->input('smtp_host'), (int) $this->input('smtp_port'));
                if ($problem !== null) {
                    $validator->errors()->add('smtp_host', $problem);
                }
            },
        ];
    }
}
