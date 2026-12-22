<?php

namespace App\Services\Contacts;

use App\Enums\ContactType;
use App\Models\ContactEmail;
use App\Models\User;
use App\Support\ContactFields;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/**
 * Imports contacts from a CSV file. Every row is checked with the same rules as the contact form; rows with errors
 * and rows that repeat an existing contact (or an earlier row) are reported and skipped, the rest are created.
 * A preview runs the same checks without saving anything.
 */
class ContactImporter
{
    public const MAX_ROWS = 1000;

    /** CSV heading (lower case, words joined by "_") => contact field. */
    private const COLUMNS = [
        'type' => 'contact_type', 'contact_type' => 'contact_type', 'kind' => 'contact_type',
        'first_name' => 'first_name', 'firstname' => 'first_name', 'first' => 'first_name', 'given_name' => 'first_name',
        'last_name' => 'last_name', 'lastname' => 'last_name', 'last' => 'last_name', 'surname' => 'last_name', 'family_name' => 'last_name',
        'company' => 'company_name', 'company_name' => 'company_name', 'organization' => 'company_name', 'organisation' => 'company_name', 'business' => 'company_name',
        'name' => 'display_name', 'display_name' => 'display_name', 'full_name' => 'display_name', 'contact_name' => 'display_name',
        'email' => 'primary_email', 'primary_email' => 'primary_email', 'email_address' => 'primary_email', 'e_mail' => 'primary_email',
        'additional_emails' => 'emails', 'other_emails' => 'emails', 'emails' => 'emails', 'cc' => 'emails',
        'phone' => 'phone', 'phone_number' => 'phone', 'telephone' => 'phone', 'mobile' => 'phone', 'tel' => 'phone',
        'address' => 'line1', 'address_line1' => 'line1', 'address_line_1' => 'line1', 'address1' => 'line1', 'street' => 'line1', 'line1' => 'line1',
        'address_line2' => 'line2', 'address_line_2' => 'line2', 'address2' => 'line2', 'line2' => 'line2',
        'city' => 'city', 'town' => 'city',
        'region' => 'region', 'state' => 'region', 'province' => 'region', 'county' => 'region',
        'postal_code' => 'postal_code', 'zip' => 'postal_code', 'zip_code' => 'postal_code', 'postcode' => 'postal_code',
        'country' => 'country',
        'tax_id' => 'tax_id', 'vat' => 'tax_id', 'vat_number' => 'tax_id', 'tin' => 'tax_id', 'tax_number' => 'tax_id',
        'currency' => 'default_currency', 'default_currency' => 'default_currency',
        'payment_terms' => 'default_payment_terms', 'default_payment_terms' => 'default_payment_terms', 'terms' => 'default_payment_terms',
        'notes' => 'notes', 'note' => 'notes', 'comments' => 'notes',
    ];

    private const ADDRESS = ['line1', 'line2', 'city', 'region', 'postal_code', 'country'];

    /** Friendlier names in row errors. */
    private const ATTRIBUTES = [
        'primary_email' => 'email', 'emails.*.email' => 'additional email', 'display_name' => 'name', 'contact_type' => 'type',
        'default_currency' => 'currency', 'default_payment_terms' => 'payment terms', 'billing_address.postal_code' => 'postal code',
    ];

    public function __construct(private readonly ContactWriter $writer) {}

    /**
     * @return array{rows: list<array{row: int, status: string, display_name: string, email: string|null, errors: list<string>}>, ignored_columns: list<string>, summary: array{total: int, valid: int, invalid: int, duplicate: int, created: int}}
     */
    public function run(User $user, string $path, bool $commit): array
    {
        [$headings, $records] = $this->read($path);
        $fields = array_map(fn (string $heading): ?string => self::COLUMNS[$heading] ?? null, $headings);
        $ignored = array_values(array_filter($headings, fn (string $heading): bool => $heading !== '' && ! isset(self::COLUMNS[$heading])));

        [$knownEmails, $knownNames] = $this->existing($user);
        $rows = [];
        $valid = [];
        foreach ($records as [$line, $cells]) {
            $data = $this->toContact($fields, $cells);
            $name = ContactFields::displayName($data);
            $email = $data['primary_email'] ?? null;
            $validator = Validator::make($data, ContactFields::rules(), [], self::ATTRIBUTES);
            $errors = array_values(array_unique($validator->errors()->all()));
            if ($name === '') {
                $errors[] = 'Add a name or a company name.';
            }

            $emailKeys = array_map('mb_strtolower', array_filter([$email, ...array_column($data['emails'] ?? [], 'email')]));
            $duplicate = $errors === [] && (array_intersect($emailKeys, array_keys($knownEmails)) !== [] || ($emailKeys === [] && isset($knownNames[mb_strtolower($name)])));

            $status = $errors !== [] ? 'invalid' : ($duplicate ? 'duplicate' : 'valid');
            $rows[] = ['row' => $line, 'status' => $status, 'display_name' => $name, 'email' => $email, 'errors' => $duplicate ? ['A contact with this email or name already exists.'] : $errors];

            if ($status === 'valid') {
                $valid[] = $validator->validated();
                // Later rows repeating this one count as duplicates too.
                foreach ($emailKeys as $key) {
                    $knownEmails[$key] = true;
                }
                $knownNames[mb_strtolower($name)] = true;
            }
        }

        $created = 0;
        if ($commit && $valid !== []) {
            DB::transaction(function () use ($user, $valid, &$created): void {
                foreach ($valid as $data) {
                    $this->writer->create($user, $data);
                    $created++;
                }
            });
        }

        $count = fn (string $status): int => count(array_filter($rows, fn (array $row): bool => $row['status'] === $status));

        return [
            'rows' => $rows,
            'ignored_columns' => $ignored,
            'summary' => ['total' => count($rows), 'valid' => $count('valid'), 'invalid' => $count('invalid'), 'duplicate' => $count('duplicate'), 'created' => $created],
        ];
    }

    /**
     * The normalised headings and the non-empty data rows with their line numbers. Accepts comma or semicolon
     * separated files, with or without a UTF-8 byte order mark.
     *
     * @return array{0: list<string>, 1: list<array{0: int, 1: list<string>}>}
     */
    private function read(string $path): array
    {
        $handle = fopen($path, 'rb');
        if ($handle === false) {
            throw ValidationException::withMessages(['file' => 'The file could not be read.']);
        }

        try {
            $first = fgets($handle);
            if ($first === false || trim($first) === '') {
                throw ValidationException::withMessages(['file' => 'The file is empty. The first row must hold the column headings.']);
            }
            $first = preg_replace('/^\xEF\xBB\xBF/', '', $first) ?? $first;
            $delimiter = substr_count($first, ';') > substr_count($first, ',') ? ';' : ',';
            $headings = array_map(
                fn (?string $heading): string => trim((string) preg_replace('/[^a-z0-9]+/', '_', mb_strtolower(trim((string) $heading))), '_'),
                str_getcsv($first, $delimiter, '"', ''),
            );
            if (! array_intersect($headings, array_keys(self::COLUMNS))) {
                throw ValidationException::withMessages(['file' => 'No known columns were found. Use headings such as name, company, email, phone and address.']);
            }

            $records = [];
            $line = 1;
            while (($cells = fgetcsv($handle, null, $delimiter, '"', '')) !== false) {
                $line++;
                if ($cells === [null] || implode('', array_map('trim', array_map('strval', $cells))) === '') {
                    continue;
                }
                if (count($records) >= self::MAX_ROWS) {
                    throw ValidationException::withMessages(['file' => 'A file can hold up to '.self::MAX_ROWS.' contacts. Split it into smaller files.']);
                }
                $records[] = [$line, array_map(fn (?string $cell): string => trim((string) $cell), $cells)];
            }

            return [$headings, $records];
        } finally {
            fclose($handle);
        }
    }

    /**
     * @param  list<string|null>  $fields
     * @param  list<string>  $cells
     * @return array<string, mixed>
     */
    private function toContact(array $fields, array $cells): array
    {
        $data = [];
        $address = [];
        foreach ($fields as $index => $field) {
            $value = $cells[$index] ?? '';
            if ($field === null || $value === '') {
                continue;
            }
            if (in_array($field, self::ADDRESS, true)) {
                $address[$field] = $value;
            } elseif ($field === 'emails') {
                $data['emails'] = array_map(fn (string $email): array => ['email' => $email], array_values(array_filter(array_map('trim', preg_split('/[;,|\s]+/', $value) ?: []))));
            } elseif ($field === 'default_currency') {
                $data[$field] = mb_strtoupper($value);
            } else {
                $data[$field] = $value;
            }
        }
        if ($address !== []) {
            $data['billing_address'] = $address;
        }

        $type = mb_strtolower((string) ($data['contact_type'] ?? ''));
        $data['contact_type'] = match (true) {
            in_array($type, ['company', 'business', 'organization', 'organisation'], true) => ContactType::Company->value,
            in_array($type, ['individual', 'person', 'personal'], true) => ContactType::Individual->value,
            $type === '' => isset($data['company_name']) && ! isset($data['first_name']) && ! isset($data['last_name']) ? ContactType::Company->value : ContactType::Individual->value,
            default => $type,
        };

        return $data;
    }

    /**
     * Every email address and name the user's contacts already have, lower-cased.
     *
     * @return array{0: array<string, true>, 1: array<string, true>}
     */
    private function existing(User $user): array
    {
        $emails = ContactEmail::query()->whereIn('contact_id', $user->contacts()->select('id'))->pluck('email')
            ->merge($user->contacts()->whereNotNull('primary_email')->pluck('primary_email'));
        $names = $user->contacts()->pluck('display_name');

        return [
            array_fill_keys($emails->map(fn (string $email): string => mb_strtolower($email))->all(), true),
            array_fill_keys($names->map(fn (string $name): string => mb_strtolower($name))->all(), true),
        ];
    }
}
