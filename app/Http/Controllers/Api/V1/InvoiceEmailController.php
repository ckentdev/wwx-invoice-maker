<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\ScheduleInvoiceEmailRequest;
use App\Http\Requests\SendInvoiceEmailRequest;
use App\Http\Resources\InvoiceActivityResource;
use App\Http\Resources\InvoiceEmailDeliveryResource;
use App\Http\Resources\InvoiceEmailTemplateResource;
use App\Models\Contact;
use App\Models\EmailSetting;
use App\Models\Invoice;
use App\Services\Email\EmailPlaceholders;
use App\Services\Email\EmailTemplates;
use App\Services\Email\InvoiceEmailService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Gate;

class InvoiceEmailController extends Controller
{
    /**
     * What the email composer starts with: the addresses to choose from (the invoice's recipient and the linked
     * contact's saved addresses), the default template, and the invoice's placeholder values for the preview.
     */
    public function compose(Request $request, Invoice $invoice, EmailTemplates $templates): JsonResponse
    {
        Gate::authorize('view', $invoice);
        $user = $request->user();
        $template = $templates->defaultFor($user);
        $settings = $user->emailSetting()->first() ?? new EmailSetting;

        $options = [];
        $recipientEmail = trim((string) ($invoice->recipient_details['email'] ?? ''));
        if ($recipientEmail !== '') {
            $options[mb_strtolower($recipientEmail)] = ['email' => $recipientEmail, 'label' => 'On the invoice'];
        }
        $contact = $invoice->contact_id ? Contact::with('emails')->where('user_id', $user->id)->find($invoice->contact_id) : null;
        foreach ($contact?->emails ?? [] as $row) {
            $options[mb_strtolower($row->email)] ??= ['email' => $row->email, 'label' => $row->label ?? ($row->is_primary ? 'Primary' : 'Contact')];
        }

        return response()->json(['data' => [
            'to' => array_values($options)[0]['email'] ?? null,
            'to_options' => array_values($options),
            'template' => InvoiceEmailTemplateResource::make($template)->resolve($request),
            'templates' => InvoiceEmailTemplateResource::collection($user->emailTemplates()->orderByDesc('is_default')->orderBy('name')->get())->resolve($request),
            'values' => EmailPlaceholders::values($invoice->loadMissing('user')),
            'ready' => $settings->isReady(),
            'provider' => $settings->provider,
            'invoice_status' => $invoice->status,
        ]]);
    }

    /**
     * Queue the email. Sending happens in the background; the response is the queued email to follow.
     */
    public function send(SendInvoiceEmailRequest $request, Invoice $invoice, InvoiceEmailService $emails): JsonResponse
    {
        $delivery = $emails->queue($request->user(), $invoice, $request->validated());

        return InvoiceEmailDeliveryResource::make($delivery)->response()->setStatusCode($delivery->wasRecentlyCreated ? 202 : 200);
    }

    /**
     * Schedule the email for later. Until then the invoice shows as Scheduled and the email can be edited, sent
     * early or canceled.
     */
    public function schedule(ScheduleInvoiceEmailRequest $request, Invoice $invoice, InvoiceEmailService $emails): JsonResponse
    {
        $delivery = $emails->schedule($request->user(), $invoice, $request->validated(), $request->sendAt());

        return InvoiceEmailDeliveryResource::make($delivery)->response()->setStatusCode($delivery->wasRecentlyCreated ? 201 : 200);
    }

    /**
     * Every email of the invoice, newest first.
     */
    public function history(Invoice $invoice): AnonymousResourceCollection
    {
        Gate::authorize('view', $invoice);

        return InvoiceEmailDeliveryResource::collection($invoice->emailDeliveries()->latest('id')->limit(100)->get());
    }

    /**
     * The invoice's activity timeline, newest first.
     */
    public function activity(Invoice $invoice): AnonymousResourceCollection
    {
        Gate::authorize('view', $invoice);

        return InvoiceActivityResource::collection($invoice->activities()->latest('id')->limit(200)->get());
    }
}
