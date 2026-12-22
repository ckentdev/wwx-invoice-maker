<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\EmailTemplateRequest;
use App\Http\Resources\InvoiceEmailTemplateResource;
use App\Models\InvoiceEmailTemplate;
use App\Services\Email\EmailPlaceholders;
use App\Services\Email\EmailTemplates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class InvoiceEmailTemplateController extends Controller
{
    /**
     * The user's email templates, default first, with the placeholders they may use.
     */
    public function index(Request $request, EmailTemplates $templates): AnonymousResourceCollection
    {
        $user = $request->user();
        $templates->ensureDefaults($user);

        return InvoiceEmailTemplateResource::collection($user->emailTemplates()->orderByDesc('is_default')->orderBy('name')->get())
            ->additional(['meta' => [
                'placeholders' => collect(EmailPlaceholders::KEYS)->map(fn (string $label, string $key): array => ['key' => $key, 'label' => $label])->values(),
                'standard' => ['subject' => InvoiceEmailTemplate::STANDARD_SUBJECT, 'body' => InvoiceEmailTemplate::STANDARD_BODY],
            ]]);
    }

    public function store(EmailTemplateRequest $request, EmailTemplates $templates): JsonResponse
    {
        $user = $request->user();
        $templates->ensureDefaults($user);
        $template = $user->emailTemplates()->create([...$request->safe()->except('is_default'), 'is_default' => false]);
        if ($request->boolean('is_default')) {
            $templates->makeDefault($template);
        }

        return InvoiceEmailTemplateResource::make($template->refresh())->response()->setStatusCode(201);
    }

    public function update(EmailTemplateRequest $request, InvoiceEmailTemplate $template, EmailTemplates $templates): InvoiceEmailTemplateResource
    {
        $template->update($request->safe()->except('is_default'));
        if ($request->boolean('is_default')) {
            $templates->makeDefault($template);
        }

        return InvoiceEmailTemplateResource::make($template->refresh());
    }

    /**
     * Delete a template. The last one cannot be deleted; when the default goes, the oldest remaining takes over.
     */
    public function destroy(Request $request, InvoiceEmailTemplate $template, EmailTemplates $templates): Response
    {
        Gate::authorize('delete', $template);
        if ($request->user()->emailTemplates()->count() <= 1) {
            throw ValidationException::withMessages(['template' => 'Keep at least one email template.']);
        }

        $template->delete();
        $templates->repairDefault($request->user());

        return response()->noContent();
    }

    /**
     * Put the standard subject and message back.
     */
    public function restore(InvoiceEmailTemplate $template): InvoiceEmailTemplateResource
    {
        Gate::authorize('update', $template);
        $template->update(['subject' => InvoiceEmailTemplate::STANDARD_SUBJECT, 'body' => InvoiceEmailTemplate::STANDARD_BODY]);

        return InvoiceEmailTemplateResource::make($template);
    }

    /**
     * Show a subject and message filled in with the user's own invoice, or with sample values.
     */
    public function preview(Request $request): JsonResponse
    {
        $user = $request->user();
        $validated = $request->validate([
            'subject' => ['required', 'string', 'max:255'],
            'body' => ['required', 'string', 'max:10000'],
            'invoice_id' => ['nullable', 'integer'],
        ]);

        $invoice = isset($validated['invoice_id']) ? $user->invoices()->with('user')->find($validated['invoice_id']) : null;
        $values = $invoice ? EmailPlaceholders::values($invoice) : EmailPlaceholders::sample(($user->emailSetting?->from_name) ?: $user->name);

        return response()->json(['data' => [
            'subject' => EmailPlaceholders::renderSubject($validated['subject'], $values),
            'body' => EmailPlaceholders::render($validated['body'], $values),
            'unknown' => array_values(array_unique([...EmailPlaceholders::unknown($validated['subject']), ...EmailPlaceholders::unknown($validated['body'])])),
        ]]);
    }
}
