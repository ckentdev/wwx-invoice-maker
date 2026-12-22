<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\ApprovalStatus;
use App\Enums\AutomationEventType;
use App\Http\Controllers\Controller;
use App\Http\Resources\AutomationEventResource;
use App\Models\RecurringInvoiceRun;
use App\Services\Automation\AutomationHealth;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\Rule;

class AutomationController extends Controller
{
    /**
     * Invoices made by recurring invoices that wait for the user's approval before they are emailed, oldest first.
     */
    public function review(Request $request): JsonResponse
    {
        $runs = RecurringInvoiceRun::query()
            ->where('user_id', $request->user()->id)
            ->where('approval_status', ApprovalStatus::Awaiting)
            ->whereHas('invoice')
            ->with(['invoice', 'rule'])
            ->orderBy('completed_at')
            ->limit(100)
            ->get();

        return response()->json(['data' => $runs->map(fn (RecurringInvoiceRun $run): array => [
            'run_id' => $run->id,
            'made_at' => $run->completed_at,
            'rule' => ['id' => $run->rule->id, 'name' => $run->rule->name],
            'invoice' => [
                'id' => $run->invoice->id,
                'invoice_number' => $run->invoice->invoice_number,
                'invoice_date' => $run->invoice->invoice_date?->toDateString(),
                'due_date' => $run->invoice->due_date?->toDateString(),
                'currency' => $run->invoice->currency,
                'grand_total' => $run->invoice->grand_total,
                'recipient_name' => $run->invoice->recipient_details['name'] ?? null,
                'recipient_email' => $run->invoice->recipient_details['email'] ?? null,
            ],
        ])->values()]);
    }

    /**
     * The automation history, newest first: every generation, review and automated email outcome.
     */
    public function events(Request $request): AnonymousResourceCollection
    {
        $validated = $request->validate([
            'outcome' => ['nullable', 'in:success,failure,waiting,info'],
            'type' => ['nullable', Rule::enum(AutomationEventType::class)],
            'rule' => ['nullable', 'integer'],
            'per_page' => ['nullable', 'integer', 'between:5,100'],
        ]);

        $events = $request->user()->automationEvents()
            ->with(['rule', 'invoice', 'emailDelivery'])
            ->when($validated['outcome'] ?? null, fn (Builder $query, string $outcome) => $query->where('outcome', $outcome))
            ->when($validated['type'] ?? null, fn (Builder $query, string $type) => $query->where('type', $type))
            ->when($validated['rule'] ?? null, fn (Builder $query, int $rule) => $query->where('recurring_invoice_rule_id', $rule))
            ->latest('id')
            ->paginate($validated['per_page'] ?? 25)
            ->withQueryString();

        return AutomationEventResource::collection($events);
    }

    /**
     * Whether the scheduler and the queue worker are running, so the app can say so when automations would
     * otherwise silently do nothing.
     */
    public function status(AutomationHealth $health): JsonResponse
    {
        return response()->json(['data' => $health->status()]);
    }
}
