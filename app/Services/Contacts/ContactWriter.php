<?php

namespace App\Services\Contacts;

use App\Models\Contact;
use App\Models\User;
use App\Support\ContactFields;
use Illuminate\Support\Facades\DB;

/**
 * Saves a contact with its email addresses. The primary email is kept both on the contact (for searching and
 * sorting) and as the primary row in contact_emails; extra addresses never repeat it.
 */
class ContactWriter
{
    private const FIELDS = [
        'contact_type', 'first_name', 'last_name', 'company_name', 'display_name', 'phone', 'billing_address', 'tax_id',
        'default_currency', 'default_payment_terms', 'default_tax_settings', 'notes',
    ];

    /**
     * Create a contact for the user from validated input.
     *
     * @param  array<string, mixed>  $data
     */
    public function create(User $user, array $data): Contact
    {
        return $this->save($user->contacts()->make(), $data);
    }

    /**
     * Replace a contact's details with validated input (a full update: fields left out are cleared).
     *
     * @param  array<string, mixed>  $data
     */
    public function save(Contact $contact, array $data): Contact
    {
        return DB::transaction(function () use ($contact, $data): Contact {
            $values = [];
            foreach (self::FIELDS as $field) {
                $values[$field] = self::clean($data[$field] ?? null);
            }
            $values['billing_address'] = self::compact($values['billing_address']);
            $values['default_tax_settings'] = self::compact($values['default_tax_settings']);
            $values['display_name'] = ContactFields::displayName($values);

            $primary = self::clean($data['primary_email'] ?? null);
            $extra = [];
            foreach ((array) ($data['emails'] ?? []) as $row) {
                $email = self::clean($row['email'] ?? null);
                if ($email !== null && ! self::sameEmail($email, $primary) && ! array_key_exists(mb_strtolower($email), $extra)) {
                    $extra[mb_strtolower($email)] = ['email' => $email, 'label' => self::clean($row['label'] ?? null), 'is_primary' => false];
                }
            }

            $contact->fill($values);
            $contact->primary_email = $primary;
            $contact->save();

            $contact->emails()->delete();
            if ($primary !== null) {
                $contact->emails()->create(['email' => $primary, 'label' => null, 'is_primary' => true]);
            }
            foreach ($extra as $row) {
                $contact->emails()->create($row);
            }

            return $contact->load('emails');
        });
    }

    /**
     * Add one more address to a contact. It becomes the primary one when the contact has none yet.
     */
    public function addEmail(Contact $contact, string $email, ?string $label): Contact
    {
        return DB::transaction(function () use ($contact, $email, $label): Contact {
            $email = trim($email);
            $exists = $contact->emails()->get()->contains(fn ($row): bool => self::sameEmail($row->email, $email));
            if (! $exists) {
                $primary = $contact->primary_email === null;
                $contact->emails()->create(['email' => $email, 'label' => self::clean($label), 'is_primary' => $primary]);
                if ($primary) {
                    $contact->forceFill(['primary_email' => $email])->save();
                }
            }

            return $contact->load('emails');
        });
    }

    private static function sameEmail(?string $a, ?string $b): bool
    {
        return $a !== null && $b !== null && mb_strtolower($a) === mb_strtolower($b);
    }

    private static function clean(mixed $value): mixed
    {
        if (is_string($value)) {
            $value = trim($value);

            return $value === '' ? null : $value;
        }

        return is_array($value) ? array_map(self::clean(...), $value) : $value;
    }

    /**
     * @param  array<string, mixed>|null  $value
     * @return array<string, mixed>|null
     */
    private static function compact(?array $value): ?array
    {
        $value = array_filter($value ?? [], fn (mixed $part): bool => $part !== null);

        return $value === [] ? null : $value;
    }
}
