<?php

namespace App\Support;

use App\Enums\ContactType;
use App\Enums\TaxMode;
use App\Models\Contact;
use Illuminate\Validation\Rule;

/**
 * Validation for a contact, shared by the API and the CSV importer so an imported row passes the same checks.
 */
final class ContactFields
{
    private function __construct() {}

    /**
     * @return array<string, mixed>
     */
    public static function rules(): array
    {
        return [
            'contact_type' => ['required', Rule::enum(ContactType::class)],
            'first_name' => ['nullable', 'string', 'max:100'],
            'last_name' => ['nullable', 'string', 'max:100'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'display_name' => ['nullable', 'string', 'max:255'],
            'primary_email' => ['nullable', 'string', 'email', 'max:255'],
            'emails' => ['nullable', 'array', 'max:10'],
            'emails.*' => ['array:email,label'],
            'emails.*.email' => ['required', 'string', 'email', 'max:255'],
            'emails.*.label' => ['nullable', 'string', 'max:50'],
            'phone' => ['nullable', 'string', 'max:50'],
            'billing_address' => ['nullable', 'array:'.implode(',', Contact::ADDRESS_KEYS)],
            'billing_address.line1' => ['nullable', 'string', 'max:255'],
            'billing_address.line2' => ['nullable', 'string', 'max:255'],
            'billing_address.city' => ['nullable', 'string', 'max:100'],
            'billing_address.region' => ['nullable', 'string', 'max:100'],
            'billing_address.postal_code' => ['nullable', 'string', 'max:30'],
            'billing_address.country' => ['nullable', 'string', 'max:100'],
            'tax_id' => ['nullable', 'string', 'max:100'],
            'default_currency' => ['nullable', 'string', Rule::in(InvoiceFields::currencyCodes())],
            'default_payment_terms' => ['nullable', 'string', 'max:255'],
            'default_tax_settings' => ['nullable', 'array:tax_rate,tax_mode'],
            'default_tax_settings.tax_rate' => InvoiceFields::amount('nullable', '100'),
            'default_tax_settings.tax_mode' => ['nullable', Rule::enum(TaxMode::class)],
            'notes' => ['nullable', 'string', 'max:10000'],
        ];
    }

    /**
     * The name lists show: the one given, else the company for a company (or when there is no person's name),
     * else the person's name. Empty when there is nothing to call the contact.
     *
     * @param  array<string, mixed>  $data
     */
    public static function displayName(array $data): string
    {
        $given = trim((string) ($data['display_name'] ?? ''));
        $company = trim((string) ($data['company_name'] ?? ''));
        $person = trim(trim((string) ($data['first_name'] ?? '')).' '.trim((string) ($data['last_name'] ?? '')));
        $type = $data['contact_type'] ?? null;
        $isCompany = $type === ContactType::Company || $type === ContactType::Company->value;

        if ($given !== '') {
            return $given;
        }

        return ($isCompany || $person === '') && $company !== '' ? $company : $person;
    }
}
