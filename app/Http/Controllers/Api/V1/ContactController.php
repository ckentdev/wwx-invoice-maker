<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\ContactRequest;
use App\Http\Resources\ContactResource;
use App\Http\Resources\InvoiceSummaryResource;
use App\Models\Contact;
use App\Services\Contacts\ContactDuplicates;
use App\Services\Contacts\ContactImporter;
use App\Services\Contacts\ContactWriter;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class ContactController extends Controller
{
    /**
     * Sortable columns, by the name the client sends. A leading "-" sorts descending.
     */
    private const SORTS = [
        'name' => 'display_name',
        'company' => 'company_name',
        'email' => 'primary_email',
        'invoices' => 'invoices_count',
        'last_invoice' => 'invoices_max_invoice_date',
        'created' => 'created_at',
        'updated' => 'updated_at',
    ];

    /**
     * The signed-in user's contacts with their invoice count and latest invoice date: searchable by name,
     * company or any email address, sortable and paginated.
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        $sorts = array_keys(self::SORTS);
        $validated = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'sort' => ['nullable', Rule::in([...$sorts, ...array_map(fn (string $sort): string => "-{$sort}", $sorts)])],
            'per_page' => ['nullable', 'integer', 'between:5,100'],
        ]);

        $sort = $validated['sort'] ?? 'name';
        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';

        $contacts = $request->user()->contacts()
            ->withCount('invoices')
            ->withMax('invoices', 'invoice_date')
            ->when($validated['q'] ?? null, function (Builder $query, string $search): void {
                // "!" escapes LIKE wildcards the same way on MySQL and SQLite.
                $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $search).'%';
                $query->where(fn (Builder $query) => $query
                    ->whereRaw("display_name like ? escape '!'", [$pattern])
                    ->orWhereRaw("company_name like ? escape '!'", [$pattern])
                    ->orWhereRaw("first_name like ? escape '!'", [$pattern])
                    ->orWhereRaw("last_name like ? escape '!'", [$pattern])
                    ->orWhereRaw("primary_email like ? escape '!'", [$pattern])
                    ->orWhereHas('emails', fn (Builder $emails) => $emails->whereRaw("email like ? escape '!'", [$pattern])));
            })
            ->orderBy(self::SORTS[ltrim($sort, '-')], $direction)
            ->orderBy('id', $direction)
            ->paginate($validated['per_page'] ?? 20)
            ->withQueryString();

        return ContactResource::collection($contacts);
    }

    public function store(ContactRequest $request, ContactWriter $writer): JsonResponse
    {
        $contact = $writer->create($request->user(), $request->validated());

        return ContactResource::make($this->withStats($contact))->response()->setStatusCode(201);
    }

    public function show(Contact $contact): ContactResource
    {
        Gate::authorize('view', $contact);

        return ContactResource::make($this->withStats($contact->load('emails')));
    }

    /**
     * Replace the contact's details. Invoices already addressed to it keep their own copy of the old details.
     */
    public function update(ContactRequest $request, Contact $contact, ContactWriter $writer): ContactResource
    {
        return ContactResource::make($this->withStats($writer->save($contact, $request->validated())));
    }

    /**
     * Delete the contact. It is only hidden, so invoices addressed to it keep their link and their details.
     */
    public function destroy(Contact $contact): Response
    {
        Gate::authorize('delete', $contact);

        $contact->delete();

        return response()->noContent();
    }

    /**
     * Invoices addressed to the contact, newest first.
     */
    public function invoices(Request $request, Contact $contact): AnonymousResourceCollection
    {
        Gate::authorize('view', $contact);
        $validated = $request->validate(['per_page' => ['nullable', 'integer', 'between:5,100']]);

        $invoices = $contact->invoices()
            ->orderByDesc('invoice_date')
            ->orderByDesc('id')
            ->paginate($validated['per_page'] ?? 10);

        return InvoiceSummaryResource::collection($invoices);
    }

    /**
     * Add another email address to the contact.
     */
    public function addEmail(Request $request, Contact $contact, ContactWriter $writer): ContactResource
    {
        Gate::authorize('update', $contact);
        $validated = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
            'label' => ['nullable', 'string', 'max:50'],
        ]);
        if ($contact->emails()->count() >= 11) {
            abort(422, 'A contact can have up to 11 email addresses.');
        }

        return ContactResource::make($this->withStats($writer->addEmail($contact, $validated['email'], $validated['label'] ?? null)));
    }

    /**
     * Existing contacts that look like the one being entered, to warn before creating a duplicate.
     */
    public function duplicates(Request $request, ContactDuplicates $duplicates): AnonymousResourceCollection
    {
        $validated = $request->validate([
            'name' => ['nullable', 'string', 'max:255'],
            'company' => ['nullable', 'string', 'max:255'],
            'emails' => ['nullable', 'array', 'max:11'],
            'emails.*' => ['nullable', 'string', 'max:255'],
            'ignore' => ['nullable', 'integer'],
        ]);
        $user = $request->user();
        $emails = array_values(array_filter($validated['emails'] ?? []));

        $matches = $duplicates->find($user, $validated['name'] ?? null, $emails, $validated['ignore'] ?? null)
            ->merge(isset($validated['company']) ? $duplicates->find($user, $validated['company'], [], $validated['ignore'] ?? null) : [])
            ->unique('id')
            ->values();

        return ContactResource::collection($matches);
    }

    /**
     * Check a CSV file (mode "preview") or import its valid rows (mode "import"). Reports every row's outcome.
     */
    public function import(Request $request, ContactImporter $importer): JsonResponse
    {
        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:csv,txt', 'max:2048'],
            'mode' => ['required', Rule::in(['preview', 'import'])],
        ]);

        $result = $importer->run($request->user(), $validated['file']->getRealPath(), $validated['mode'] === 'import');

        return response()->json(['data' => $result], $validated['mode'] === 'import' && $result['summary']['created'] > 0 ? 201 : 200);
    }

    private function withStats(Contact $contact): Contact
    {
        return $contact->loadCount('invoices')->loadMax('invoices', 'invoice_date');
    }
}
