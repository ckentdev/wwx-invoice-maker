<?php

namespace App\Http\Requests;

use App\Models\Contact;
use App\Support\ContactFields;
use Illuminate\Auth\Access\Response;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Validator;

/**
 * Create a contact, or replace one's details (PUT). Another user's contact answers 404 through the policy.
 */
class ContactRequest extends FormRequest
{
    public function authorize(): Response|bool
    {
        $contact = $this->route('contact');

        return $contact instanceof Contact ? Gate::inspect('update', $contact) : true;
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return ContactFields::rules();
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'primary_email' => 'email',
            'emails.*.email' => 'additional email',
            'display_name' => 'display name',
        ];
    }

    /**
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if (! $validator->errors()->has('display_name') && ContactFields::displayName($this->all()) === '') {
                    $validator->errors()->add('display_name', 'Enter a name or a company name.');
                }
            },
        ];
    }
}
