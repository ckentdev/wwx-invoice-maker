<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\InvoiceStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreInvoiceRequest;
use App\Http\Requests\UpdateInvoiceRequest;
use App\Http\Resources\InvoiceResource;
use App\Http\Resources\InvoiceSummaryResource;
use App\Models\Invoice;
use App\Services\InvoiceWriter;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class InvoiceController extends Controller
{
    /**
     * Sortable columns, by the name the client sends. A leading "-" sorts descending.
     */
    private const SORTS = [
        'invoice_number' => 'invoice_number',
        'name' => 'name',
        'client' => 'client_name',
        'invoice_date' => 'invoice_date',
        'due_date' => 'due_date',
        'total' => 'grand_total',
        'updated' => 'updated_at',
    ];

    /**
     * The signed-in user's invoices: searchable by number, name or client, sortable and paginated.
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        $sorts = array_keys(self::SORTS);
        $validated = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', Rule::enum(InvoiceStatus::class)],
            'sort' => ['nullable', Rule::in([...$sorts, ...array_map(fn (string $sort): string => "-{$sort}", $sorts)])],
            'per_page' => ['nullable', 'integer', 'between:5,100'],
        ]);

        $sort = $validated['sort'] ?? '-updated';
        $direction = str_starts_with($sort, '-') ? 'desc' : 'asc';

        $invoices = $request->user()->invoices()
            ->with('latestEmailDelivery')
            ->when($validated['q'] ?? null, function (Builder $query, string $search): void {
                // "!" escapes LIKE wildcards the same way on MySQL and SQLite.
                $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $search).'%';
                $query->where(fn (Builder $query) => $query
                    ->whereRaw("invoice_number like ? escape '!'", [$pattern])
                    ->orWhereRaw("name like ? escape '!'", [$pattern])
                    ->orWhereRaw("client_name like ? escape '!'", [$pattern]));
            })
            ->when($validated['status'] ?? null, fn (Builder $query, string $status) => $query->where('status', $status))
            ->orderBy(self::SORTS[ltrim($sort, '-')], $direction)
            ->orderBy('id', $direction)
            ->paginate($validated['per_page'] ?? 15)
            ->withQueryString();

        return InvoiceSummaryResource::collection($invoices);
    }

    /**
     * Create an invoice; a number is allocated unless one is given.
     */
    public function store(StoreInvoiceRequest $request, InvoiceWriter $writer): JsonResponse
    {
        $invoice = $writer->create($request->user(), $request->validated());

        return InvoiceResource::make($invoice)->response()->setStatusCode(201);
    }

    /**
     * One invoice with its line items.
     */
    public function show(Invoice $invoice): InvoiceResource
    {
        Gate::authorize('view', $invoice);

        return InvoiceResource::make($invoice->load('items'));
    }

    /**
     * Replace an invoice's content and line items.
     */
    public function update(UpdateInvoiceRequest $request, Invoice $invoice, InvoiceWriter $writer): InvoiceResource
    {
        return InvoiceResource::make($writer->update($invoice, $request->validated()));
    }

    /**
     * Move an invoice to the trash. Its number stays reserved.
     */
    public function destroy(Invoice $invoice): Response
    {
        Gate::authorize('delete', $invoice);

        $invoice->delete();

        return response()->noContent();
    }
}
