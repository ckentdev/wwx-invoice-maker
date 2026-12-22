<?php

namespace App\Http\Requests;

use App\Support\Layout\LayoutValidator;
use Illuminate\Auth\Access\Response;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Rename, describe or redesign a custom template. Built-in templates are refused by the policy.
 */
class UpdateInvoiceTemplateRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): Response
    {
        return Gate::inspect('update', $this->route('template'));
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:80', Rule::unique('invoice_templates', 'name')->where('user_id', $this->user()->id)->ignore($this->route('template'))],
            'description' => ['sometimes', 'nullable', 'string', 'max:500'],
            'layout_config' => ['sometimes', 'required', 'array'],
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
            function (Validator $validator): void {
                if (is_array($this->input('layout_config'))) {
                    LayoutValidator::addErrors($validator, 'layout_config', $this->input('layout_config'));
                }
            },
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
            'name.unique' => 'You already have a template with this name.',
        ];
    }
}
