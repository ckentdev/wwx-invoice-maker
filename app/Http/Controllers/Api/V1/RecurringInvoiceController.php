<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\RecurringRuleStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\RecurringInvoiceRequest;
use App\Http\Requests\ScheduleInvoiceEmailRequest;
use App\Http\Resources\RecurringInvoiceRuleResource;
use App\Http\Resources\RecurringInvoiceRunResource;
use App\Models\Contact;
use App\Models\Invoice;
use App\Models\InvoiceTemplate;
use App\Models\RecurringInvoiceRule;
use App\Models\RecurringInvoiceRun;
use App\Services\Recurring\RecurrenceSchedule;
use App\Services\Recurring\RecurringInvoiceConfig;
use App\Services\Recurring\RecurringInvoicePlanner;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class RecurringInvoiceController extends Controller
{
    public function __construct(private readonly RecurringInvoicePlanner $planner) {}

    /**
     * The user's recurring invoices with their last result, soonest next run first.
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        $validated = $request->validate([
            'status' => ['nullable', Rule::enum(RecurringRuleStatus::class)],
            'per_page' => ['nullable', 'integer', 'between:5,100'],
        ]);

        $rules = $request->user()->recurringInvoiceRules()
            ->with(['contact', 'latestRun'])
            ->when($validated['status'] ?? null, fn ($query, string $status) => $query->where('status', $status))
            ->orderByRaw('next_run_at is null')
            ->orderBy('next_run_at')
            ->orderBy('name')
            ->paginate($validated['per_page'] ?? 20)
            ->withQueryString();

        return RecurringInvoiceRuleResource::collection($rules);
    }

    /**
     * Start a recurring invoice from one of the user's invoices: its content is copied and then kept separately.
     */
    public function store(RecurringInvoiceRequest $request): JsonResponse
    {
        $user = $request->user();
        $source = Invoice::query()->where('user_id', $user->id)->findOrFail($request->validated('source_invoice_id'));

        $rule = DB::transaction(function () use ($request, $user, $source): RecurringInvoiceRule {
            $rule = new RecurringInvoiceRule;
            $rule->user()->associate($user);
            $rule->source_invoice_id = $source->id;
            $rule->invoice_config = RecurringInvoiceConfig::fromInvoice($source);
            $rule->contact_id = $source->contact_id;
            $rule->template_id = $source->template_id;
            $rule->status = RecurringRuleStatus::Active;
            $this->apply($rule, $request);
            $this->planner->reschedule($rule);
            $rule->save();

            return $rule;
        });

        return $this->resource($rule)->response()->setStatusCode(201);
    }

    public function show(RecurringInvoiceRule $recurringInvoice): RecurringInvoiceRuleResource
    {
        Gate::authorize('view', $recurringInvoice);

        return $this->resource($recurringInvoice);
    }

    /**
     * Change the schedule or the content. Changing the schedule of an active one moves its next run; invoices
     * already made are not touched.
     */
    public function update(RecurringInvoiceRequest $request, RecurringInvoiceRule $recurringInvoice): RecurringInvoiceRuleResource
    {
        DB::transaction(function () use ($request, $recurringInvoice): void {
            $rule = RecurringInvoiceRule::query()->lockForUpdate()->findOrFail($recurringInvoice->id);
            if ($request->filled('source_invoice_id')) {
                $source = Invoice::query()->where('user_id', $rule->user_id)->findOrFail($request->validated('source_invoice_id'));
                $rule->source_invoice_id = $source->id;
                $rule->invoice_config = RecurringInvoiceConfig::fromInvoice($source);
            }
            $this->apply($rule, $request);
            if ($rule->isDirty(['recurrence_type', 'recurrence_interval', 'schedule_config', 'timezone', 'start_at', 'end_at', 'end_after_count'])) {
                $this->planner->reschedule($rule);
            }
            $rule->save();
            $recurringInvoice->setRawAttributes($rule->getAttributes(), true);
        });

        return $this->resource($recurringInvoice->refresh());
    }

    /**
     * Archive it: no more runs. The invoices it made stay as they are.
     */
    public function destroy(RecurringInvoiceRule $recurringInvoice): Response
    {
        Gate::authorize('delete', $recurringInvoice);

        $recurringInvoice->forceFill(['next_run_at' => null])->save();
        $recurringInvoice->delete();

        return response()->noContent();
    }

    public function pause(RecurringInvoiceRule $recurringInvoice): RecurringInvoiceRuleResource
    {
        return $this->changeStatus($recurringInvoice, [RecurringRuleStatus::Active], RecurringRuleStatus::Paused, 'Only an active recurring invoice can be paused.');
    }

    /**
     * Resume a paused one. Dates missed while it was paused are skipped, not made up.
     */
    public function resume(RecurringInvoiceRule $recurringInvoice): RecurringInvoiceRuleResource
    {
        return $this->changeStatus($recurringInvoice, [RecurringRuleStatus::Paused], RecurringRuleStatus::Active, 'Only a paused recurring invoice can be resumed.');
    }

    /**
     * Cancel all future runs. To start again, duplicate it.
     */
    public function cancel(RecurringInvoiceRule $recurringInvoice): RecurringInvoiceRuleResource
    {
        return $this->changeStatus($recurringInvoice, [RecurringRuleStatus::Active, RecurringRuleStatus::Paused], RecurringRuleStatus::Canceled, 'This recurring invoice has already ended.');
    }

    public function runNow(RecurringInvoiceRule $recurringInvoice): JsonResponse
    {
        Gate::authorize('update', $recurringInvoice);
        $run = $this->planner->runNow($recurringInvoice);

        return RecurringInvoiceRunResource::make($run->load('invoice', 'emailDelivery'))->response()->setStatusCode(202);
    }

    /**
     * A copy with the same content and schedule, paused so it can be checked before it runs.
     */
    public function duplicate(RecurringInvoiceRule $recurringInvoice): JsonResponse
    {
        Gate::authorize('view', $recurringInvoice);

        $copy = $recurringInvoice->replicate(['next_run_at', 'last_run_at', 'generated_count', 'status', 'deleted_at']);
        $copy->name = mb_substr("{$recurringInvoice->name} (copy)", 0, 120);
        $copy->status = RecurringRuleStatus::Paused;
        $copy->generated_count = 0;
        $copy->save();

        return $this->resource($copy)->response()->setStatusCode(201);
    }

    /**
     * Every run of the recurring invoice, newest first, with the invoice each made.
     */
    public function runs(Request $request, RecurringInvoiceRule $recurringInvoice): AnonymousResourceCollection
    {
        Gate::authorize('view', $recurringInvoice);
        $validated = $request->validate(['per_page' => ['nullable', 'integer', 'between:5,100']]);

        return RecurringInvoiceRunResource::collection(
            $recurringInvoice->runs()->with(['invoice', 'emailDelivery'])->orderByDesc('scheduled_for')->orderByDesc('id')->paginate($validated['per_page'] ?? 20)
        );
    }

    public function retryRun(Request $request, RecurringInvoiceRun $run): RecurringInvoiceRunResource
    {
        if ($run->user_id !== $request->user()->id) {
            abort(404);
        }

        return RecurringInvoiceRunResource::make($this->planner->retry($run)->load('invoice', 'emailDelivery'));
    }

    /**
     * Approve an invoice made for review: email it now, or at send_at when given.
     */
    public function approveRun(Request $request, RecurringInvoiceRun $run): RecurringInvoiceRunResource
    {
        $this->ownRun($request, $run);
        $validated = $request->validate(['send_at' => ['nullable', ...array_slice(ScheduleInvoiceEmailRequest::sendAtRules(), 1)]], ['send_at.after' => 'Choose a time in the future.']);
        $sendAt = isset($validated['send_at']) ? CarbonImmutable::parse($validated['send_at'])->utc()->startOfMinute() : null;

        return RecurringInvoiceRunResource::make($this->planner->approve($run, $sendAt)->load('invoice', 'emailDelivery'));
    }

    /**
     * Keep an invoice made for review as a draft, without emailing it.
     */
    public function dismissRun(Request $request, RecurringInvoiceRun $run): RecurringInvoiceRunResource
    {
        $this->ownRun($request, $run);

        return RecurringInvoiceRunResource::make($this->planner->dismiss($run)->load('invoice', 'emailDelivery'));
    }

    private function ownRun(Request $request, RecurringInvoiceRun $run): void
    {
        if ($run->user_id !== $request->user()->id) {
            abort(404);
        }
    }

    /**
     * The next run times for a schedule that is being edited, before it is saved.
     */
    public function previewSchedule(Request $request): JsonResponse
    {
        $validated = $request->validate(RecurringInvoiceRequest::scheduleRules());
        $schedule = RecurrenceSchedule::fromArray([...$validated, 'unit' => $validated['unit'] ?? null]);

        return response()->json(['data' => array_map(fn ($at) => $at->toIso8601String(), $schedule->upcoming(now(), 5))]);
    }

    /**
     * Copy the request onto the rule: schedule, delivery, contact, design and content changes.
     */
    private function apply(RecurringInvoiceRule $rule, RecurringInvoiceRequest $request): void
    {
        $data = $request->validated();
        $rule->fill([
            'name' => $data['name'],
            'recurrence_type' => $data['recurrence_type'],
            'recurrence_interval' => $data['recurrence_type'] === 'custom' ? (int) $data['recurrence_interval'] : 1,
            'schedule_config' => array_filter([
                'time' => $data['time'],
                'day_of_month' => $data['day_of_month'] ?? null,
                'unit' => $data['recurrence_type'] === 'custom' ? $data['unit'] : null,
            ], fn ($value) => $value !== null),
            'timezone' => $data['timezone'],
            'start_at' => $data['start_at'],
            'end_at' => $data['end_at'] ?? null,
            'end_after_count' => $data['end_after_count'] ?? null,
            'auto_send' => (bool) $data['auto_send'],
            'requires_approval' => (bool) ($data['requires_approval'] ?? $rule->requires_approval ?? false),
        ]);

        $config = $rule->invoice_config;
        if ($request->has('contact_id')) {
            $rule->contact_id = $data['contact_id'];
            $config['invoice']['contact_id'] = $data['contact_id'];
        }
        if ($request->boolean('refresh_recipient') && $rule->contact_id) {
            $config['invoice']['recipient_details'] = Contact::query()->where('user_id', $rule->user_id)->findOrFail($rule->contact_id)->recipientSnapshot();
        }
        if ($request->has('template_id')) {
            $rule->template_id = $data['template_id'];
            $config['invoice']['template_id'] = $data['template_id'];
            if ($request->boolean('apply_template') && $data['template_id']) {
                $config['invoice']['layout_config'] = InvoiceTemplate::query()->findOrFail($data['template_id'])->layout_config;
            }
        }
        foreach (['currency', 'payment_terms', 'notes', 'recipient_details', 'items'] as $field) {
            if (array_key_exists($field, $data['invoice'] ?? [])) {
                $config['invoice'][$field] = $data['invoice'][$field];
            }
        }
        if (array_key_exists('due_days', $data['invoice'] ?? [])) {
            $config['due_days'] = $data['invoice']['due_days'];
        }
        $config['version'] = RecurringInvoiceRule::CONFIG_VERSION;

        // The content must still make a valid invoice; say what is wrong now rather than at the next run.
        try {
            RecurringInvoiceConfig::validate(RecurringInvoiceConfig::payload($rule->forceFill(['invoice_config' => $config]), now()->toImmutable()), $request->user());
        } catch (ValidationException $invalid) {
            throw ValidationException::withMessages(collect($invalid->errors())->mapWithKeys(fn ($messages, $key) => ["invoice.{$key}" => $messages])->all());
        }
    }

    /**
     * @param  list<RecurringRuleStatus>  $from
     */
    private function changeStatus(RecurringInvoiceRule $rule, array $from, RecurringRuleStatus $to, string $refusal): RecurringInvoiceRuleResource
    {
        Gate::authorize('update', $rule);

        DB::transaction(function () use ($rule, $from, $to, $refusal): void {
            $locked = RecurringInvoiceRule::query()->lockForUpdate()->findOrFail($rule->id);
            if (! in_array($locked->status, $from, true)) {
                throw ValidationException::withMessages(['status' => $refusal]);
            }
            $locked->status = $to;
            if ($to === RecurringRuleStatus::Active) {
                $this->planner->reschedule($locked);
            } elseif ($to === RecurringRuleStatus::Canceled) {
                $locked->next_run_at = null;
            }
            $locked->save();
        });

        return $this->resource($rule->refresh());
    }

    private function resource(RecurringInvoiceRule $rule): RecurringInvoiceRuleResource
    {
        $resource = RecurringInvoiceRuleResource::make($rule->load(['contact', 'latestRun']));
        $resource->withUpcoming = true;

        return $resource;
    }
}
