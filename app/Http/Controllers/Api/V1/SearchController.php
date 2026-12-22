<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Contact;
use App\Models\Invoice;
use App\Models\StickyNote;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class SearchController extends Controller
{
    /**
     * Search the signed-in user's records for the command palette. Each result names its type and, when it has
     * its own page, the link to open.
     */
    public function __invoke(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'q' => ['required', 'string', 'min:2', 'max:100'],
        ]);

        // "!" escapes LIKE wildcards the same way on MySQL and SQLite (SQLite has no default escape character).
        $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $validated['q']).'%';

        $invoices = $request->user()->invoices()
            ->where(fn (Builder $query) => $query->whereRaw("invoice_number like ? escape '!'", [$pattern])->orWhereRaw("name like ? escape '!'", [$pattern])->orWhereRaw("client_name like ? escape '!'", [$pattern]))
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(10)
            ->get()
            ->map(fn (Invoice $invoice): array => [
                'type' => 'invoice',
                'id' => $invoice->id,
                'title' => $invoice->invoice_number,
                'subtitle' => implode(' · ', array_filter([$invoice->name, $invoice->client_name])) ?: null,
                'link' => "/invoices/{$invoice->id}",
            ]);

        $notes = $request->user()->stickyNotes()
            ->where(fn (Builder $query) => $query->whereRaw("title like ? escape '!'", [$pattern])->orWhereRaw("body like ? escape '!'", [$pattern]))
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(10)
            ->get()
            ->map(fn (StickyNote $note): array => [
                'type' => 'note',
                'id' => $note->id,
                'title' => $note->title ?: Str::limit((string) $note->body, 60) ?: 'Untitled note',
                'subtitle' => $note->title ? Str::limit((string) $note->body, 80) : null,
                'link' => null,
            ]);

        $contacts = $request->user()->contacts()
            ->where(fn (Builder $query) => $query
                ->whereRaw("display_name like ? escape '!'", [$pattern])
                ->orWhereRaw("company_name like ? escape '!'", [$pattern])
                ->orWhereRaw("primary_email like ? escape '!'", [$pattern]))
            ->orderBy('display_name')
            ->orderBy('id')
            ->limit(10)
            ->get()
            ->map(fn (Contact $contact): array => [
                'type' => 'contact',
                'id' => $contact->id,
                'title' => $contact->display_name,
                'subtitle' => implode(' · ', array_filter([$contact->company_name !== $contact->display_name ? $contact->company_name : null, $contact->primary_email])) ?: null,
                'link' => "/contacts/{$contact->id}",
            ]);

        return response()->json(['data' => $invoices->concat($contacts)->concat($notes)->values()]);
    }
}
