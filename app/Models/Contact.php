<?php

namespace App\Models;

use App\Enums\ContactType;
use Database\Factories\ContactFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Someone the user invoices. Choosing a contact on an invoice copies its details into the invoice's own recipient
 * snapshot, so later edits here never rewrite an invoice. Emails and the display name are set by ContactWriter.
 */
#[Fillable([
    'contact_type',
    'first_name',
    'last_name',
    'company_name',
    'display_name',
    'phone',
    'billing_address',
    'tax_id',
    'default_currency',
    'default_payment_terms',
    'default_tax_settings',
    'notes',
])]
class Contact extends Model
{
    /** @use HasFactory<ContactFactory> */
    use HasFactory, SoftDeletes;

    public const ADDRESS_KEYS = ['line1', 'line2', 'city', 'region', 'postal_code', 'country'];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'contact_type' => ContactType::class,
            'billing_address' => 'array',
            'default_tax_settings' => 'array',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Every email address, the primary first.
     *
     * @return HasMany<ContactEmail, $this>
     */
    public function emails(): HasMany
    {
        return $this->hasMany(ContactEmail::class)->orderByDesc('is_primary')->orderBy('id');
    }

    /**
     * @return HasMany<Invoice, $this>
     */
    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    /**
     * The details an invoice copies when this contact is chosen as its recipient.
     *
     * @return array{name: string, company: string|null, address: string|null, email: string|null, phone: string|null, tax_id: string|null}
     */
    public function recipientSnapshot(): array
    {
        $person = trim(implode(' ', array_filter([$this->first_name, $this->last_name])));
        $company = $this->company_name ?: null;

        return [
            'name' => $person !== '' ? $person : $this->display_name,
            'company' => $person === '' && $company === $this->display_name ? null : $company,
            'address' => self::formatAddress($this->billing_address) ?: null,
            'email' => $this->primary_email,
            'phone' => $this->phone,
            'tax_id' => $this->tax_id,
        ];
    }

    /**
     * A postal address as printed: street lines, then "city region postal code", then the country.
     *
     * @param  array<string, string|null>|null  $address
     */
    public static function formatAddress(?array $address): string
    {
        $address ??= [];
        $locality = trim(implode(' ', array_filter([$address['city'] ?? null, $address['region'] ?? null, $address['postal_code'] ?? null])));
        $lines = array_map('trim', [(string) ($address['line1'] ?? ''), (string) ($address['line2'] ?? ''), $locality, (string) ($address['country'] ?? '')]);

        return implode("\n", array_values(array_filter($lines, fn (string $line): bool => $line !== '')));
    }
}
