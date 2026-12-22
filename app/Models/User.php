<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use App\Enums\ThemeBrand;
use App\Enums\ThemeMode;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

#[Fillable(['name', 'email', 'password', 'google_id', 'theme_brand', 'theme_custom_color', 'theme_mode'])]
#[Hidden(['password', 'remember_token', 'google_id'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'theme_brand' => ThemeBrand::class,
            'theme_mode' => ThemeMode::class,
        ];
    }

    /**
     * @return HasOne<EmailSetting, $this>
     */
    public function emailSetting(): HasOne
    {
        return $this->hasOne(EmailSetting::class);
    }

    /**
     * @return HasMany<InvoiceEmailTemplate, $this>
     */
    public function emailTemplates(): HasMany
    {
        return $this->hasMany(InvoiceEmailTemplate::class);
    }

    /**
     * @return HasMany<InvoiceEmailDelivery, $this>
     */
    public function emailDeliveries(): HasMany
    {
        return $this->hasMany(InvoiceEmailDelivery::class);
    }

    /**
     * @return HasMany<RecurringInvoiceRule, $this>
     */
    public function recurringInvoiceRules(): HasMany
    {
        return $this->hasMany(RecurringInvoiceRule::class);
    }

    /**
     * @return HasOne<AutomationSetting, $this>
     */
    public function automationSetting(): HasOne
    {
        return $this->hasOne(AutomationSetting::class);
    }

    /**
     * The saved automation settings, or the defaults when there are none yet.
     */
    public function automation(): AutomationSetting
    {
        return $this->automationSetting()->first() ?? AutomationSetting::defaults($this);
    }

    /**
     * @return HasMany<AutomationEvent, $this>
     */
    public function automationEvents(): HasMany
    {
        return $this->hasMany(AutomationEvent::class);
    }

    /**
     * @return HasMany<Contact, $this>
     */
    public function contacts(): HasMany
    {
        return $this->hasMany(Contact::class);
    }

    /**
     * @return HasMany<Invoice, $this>
     */
    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    /**
     * @return HasMany<InvoiceTemplate, $this>
     */
    public function invoiceTemplates(): HasMany
    {
        return $this->hasMany(InvoiceTemplate::class);
    }

    /**
     * @return HasOne<InvoiceNumberSetting, $this>
     */
    public function invoiceNumberSetting(): HasOne
    {
        return $this->hasOne(InvoiceNumberSetting::class);
    }

    /**
     * @return HasOne<AccountSetting, $this>
     */
    public function accountSetting(): HasOne
    {
        return $this->hasOne(AccountSetting::class);
    }

    /**
     * @return HasMany<Asset, $this>
     */
    public function assets(): HasMany
    {
        return $this->hasMany(Asset::class);
    }

    /**
     * @return HasMany<StickyNote, $this>
     */
    public function stickyNotes(): HasMany
    {
        return $this->hasMany(StickyNote::class);
    }
}
