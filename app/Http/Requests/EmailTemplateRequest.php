<?php

namespace App\Http\Requests;

use App\Models\InvoiceEmailTemplate;
use App\Services\Email\EmailPlaceholders;
use Illuminate\Auth\Access\Response;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Create or change an email template. Only the documented placeholders may be used.
 */
class EmailTemplateRequest extends FormRequest
{
    public function authorize(): Response|bool
    {
        $template = $this->route('template');

        return $template instanceof InvoiceEmailTemplate ? Gate::inspect('update', $template) : true;
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $template = $this->route('template');
        $unique = Rule::unique('invoice_email_templates', 'name')->where('user_id', $this->user()->id);

        return [
            'name' => ['required', 'string', 'max:80', $template instanceof InvoiceEmailTemplate ? $unique->ignore($template) : $unique],
            'subject' => ['required', 'string', 'max:255'],
            'body' => ['required', 'string', 'max:10000'],
            'is_default' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ['name.unique' => 'You already have an email template with this name.'];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [fn (Validator $validator) => self::checkPlaceholders($validator, $this->only(['subject', 'body']))];
    }

    /**
     * @param  array<string, mixed>  $fields
     */
    public static function checkPlaceholders(Validator $validator, array $fields): void
    {
        foreach ($fields as $field => $text) {
            $unknown = is_string($text) ? EmailPlaceholders::unknown($text) : [];
            if ($unknown !== [] && ! $validator->errors()->has($field)) {
                $list = implode(', ', array_map(fn (string $name): string => '{{'.$name.'}}', $unknown));
                $validator->errors()->add($field, "Unknown placeholder: {$list}. Use one of the placeholders listed.");
            }
        }
    }
}
