<?php

namespace App\Services\Contacts;

use App\Models\Contact;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * Finds the user's existing contacts that look like the same person or company: the same email address (any of
 * theirs), or the same name or company name, ignoring case. Used to warn, never to block.
 */
class ContactDuplicates
{
    /**
     * @param  list<string>  $emails
     * @return Collection<int, Contact>
     */
    public function find(User $user, ?string $name, array $emails, ?int $ignoreId = null, int $limit = 5): Collection
    {
        $name = mb_strtolower(trim((string) $name));
        $emails = array_values(array_unique(array_filter(array_map(fn (string $email): string => mb_strtolower(trim($email)), $emails))));
        if ($name === '' && $emails === []) {
            return new Collection;
        }

        return $user->contacts()
            ->when($ignoreId, fn (Builder $query, int $id) => $query->whereKeyNot($id))
            ->where(function (Builder $query) use ($name, $emails): void {
                if ($name !== '') {
                    $query->orWhereRaw('lower(display_name) = ?', [$name])->orWhereRaw('lower(company_name) = ?', [$name]);
                }
                if ($emails !== []) {
                    $placeholders = implode(',', array_fill(0, count($emails), '?'));
                    $query->orWhereRaw("lower(primary_email) in ({$placeholders})", $emails)
                        ->orWhereHas('emails', fn (Builder $emailQuery) => $emailQuery->whereRaw("lower(email) in ({$placeholders})", $emails));
                }
            })
            ->orderBy('display_name')
            ->limit($limit)
            ->get();
    }
}
