<?php

namespace App\Services\Email;

use App\Models\InvoiceEmailTemplate;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * The user's email templates. Every account starts with the standard template as its default; exactly one
 * template is the default whenever any exist.
 */
class EmailTemplates
{
    /**
     * Create the standard template the first time the user's templates are needed.
     */
    public function ensureDefaults(User $user): void
    {
        if ($user->emailTemplates()->exists()) {
            return;
        }

        $user->emailTemplates()->create([
            'name' => InvoiceEmailTemplate::STANDARD_NAME,
            'subject' => InvoiceEmailTemplate::STANDARD_SUBJECT,
            'body' => InvoiceEmailTemplate::STANDARD_BODY,
            'is_default' => true,
        ]);
    }

    public function defaultFor(User $user): InvoiceEmailTemplate
    {
        $this->ensureDefaults($user);

        return $user->emailTemplates()->orderByDesc('is_default')->orderBy('id')->firstOrFail();
    }

    /**
     * Make one template the default, and no other.
     */
    public function makeDefault(InvoiceEmailTemplate $template): void
    {
        DB::transaction(function () use ($template): void {
            InvoiceEmailTemplate::query()->where('user_id', $template->user_id)->whereKeyNot($template->id)->update(['is_default' => false]);
            $template->forceFill(['is_default' => true])->save();
        });
    }

    /**
     * After the default is deleted, the oldest remaining template takes over.
     */
    public function repairDefault(User $user): void
    {
        if ($user->emailTemplates()->where('is_default', true)->doesntExist()) {
            $user->emailTemplates()->orderBy('id')->first()?->forceFill(['is_default' => true])->save();
        }
    }
}
