<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\EmailDeliveryStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateScheduledEmailRequest;
use App\Http\Resources\InvoiceEmailDeliveryResource;
use App\Models\InvoiceEmailDelivery;
use App\Services\Email\InvoiceEmailService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class InvoiceEmailDeliveryController extends Controller
{
    /**
     * The user's invoice emails, newest first, filterable by status, date, recipient and invoice number.
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        $validated = $request->validate([
            'status' => ['nullable', Rule::enum(EmailDeliveryStatus::class)],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'recipient' => ['nullable', 'string', 'max:255'],
            'invoice' => ['nullable', 'string', 'max:64'],
            'source' => ['nullable', 'in:manual,automated'],
            'per_page' => ['nullable', 'integer', 'between:5,100'],
        ]);
        $like = fn (string $value): string => '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $value).'%';

        $deliveries = $request->user()->emailDeliveries()
            ->with('invoice')
            ->when($validated['status'] ?? null, fn (Builder $query, string $status) => $query->where('status', $status))
            ->when($validated['from'] ?? null, fn (Builder $query, string $from) => $query->where('created_at', '>=', $from.' 00:00:00'))
            ->when($validated['to'] ?? null, fn (Builder $query, string $to) => $query->where('created_at', '<=', $to.' 23:59:59'))
            ->when($validated['recipient'] ?? null, fn (Builder $query, string $recipient) => $query->whereRaw("recipient_email like ? escape '!'", [$like($recipient)]))
            ->when(($validated['source'] ?? null) === 'manual', fn (Builder $query) => $query->where('source', 'manual')->whereNull('scheduled_at'))
            ->when(($validated['source'] ?? null) === 'automated', fn (Builder $query) => $query->where(fn (Builder $any) => $any->where('source', '!=', 'manual')->orWhereNotNull('scheduled_at')))
            ->when($validated['invoice'] ?? null, fn (Builder $query, string $number) => $query->whereHas('invoice', fn (Builder $invoices) => $invoices->whereRaw("invoice_number like ? escape '!'", [$like($number)])))
            // Scheduled emails are listed by when they go out; the rest newest first.
            ->when(($validated['status'] ?? null) === 'pending', fn (Builder $query) => $query->orderBy('scheduled_at'), fn (Builder $query) => $query->latest('id'))
            ->paginate($validated['per_page'] ?? 20)
            ->withQueryString();

        return InvoiceEmailDeliveryResource::collection($deliveries);
    }

    public function show(InvoiceEmailDelivery $delivery): InvoiceEmailDeliveryResource
    {
        Gate::authorize('view', $delivery);

        return InvoiceEmailDeliveryResource::make($delivery->load('invoice'));
    }

    public function retry(InvoiceEmailDelivery $delivery, InvoiceEmailService $emails): InvoiceEmailDeliveryResource
    {
        Gate::authorize('update', $delivery);

        return InvoiceEmailDeliveryResource::make($emails->retry($delivery)->load('invoice'));
    }

    public function update(UpdateScheduledEmailRequest $request, InvoiceEmailDelivery $delivery, InvoiceEmailService $emails): InvoiceEmailDeliveryResource
    {
        return InvoiceEmailDeliveryResource::make($emails->update($delivery, $request->validated(), $request->sendAt())->load('invoice'));
    }

    /**
     * Send a scheduled email now instead of waiting for its time.
     */
    public function sendNow(InvoiceEmailDelivery $delivery, InvoiceEmailService $emails): InvoiceEmailDeliveryResource
    {
        Gate::authorize('update', $delivery);

        return InvoiceEmailDeliveryResource::make($emails->sendNow($delivery)->load('invoice'));
    }

    public function cancel(InvoiceEmailDelivery $delivery, InvoiceEmailService $emails): InvoiceEmailDeliveryResource
    {
        Gate::authorize('update', $delivery);

        return InvoiceEmailDeliveryResource::make($emails->cancel($delivery)->load('invoice'));
    }
}
