<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\DiscountApplies;
use App\Enums\InvoiceStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\InvoiceRequest;
use App\Http\Resources\InvoiceResource;
use App\Models\AccountSetting;
use App\Models\InvoiceTemplate;
use App\Services\InvoiceNumberService;
use App\Support\Layout\LayoutSpec;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class InvoiceDefaultsController extends Controller
{
    /**
     * A blank invoice filled from the user's settings, for the "new invoice" form. Nothing is saved, and the
     * number is only a preview: the real one is allocated when the invoice is first saved.
     */
    public function __invoke(Request $request, InvoiceNumberService $numbers): JsonResponse
    {
        $validated = $request->validate([
            'invoice_date' => ['sometimes', 'date_format:Y-m-d'],
            'template_id' => ['sometimes', 'integer', InvoiceRequest::availableTemplate($request->user()->id)],
        ]);
        $template = isset($validated['template_id']) ? InvoiceTemplate::find($validated['template_id']) : null;

        $user = $request->user();
        $settings = AccountSetting::forUser($user);
        $invoiceDate = Carbon::parse($validated['invoice_date'] ?? now()->toDateString());

        return response()->json(['data' => [
            'invoice_number_preview' => $numbers->preview($user, $invoiceDate),
            'status' => InvoiceStatus::Draft,
            'title' => 'Invoice',
            'invoice_date' => $invoiceDate->toDateString(),
            'due_date' => $invoiceDate->copy()->addDays($settings->payment_terms_days)->toDateString(),
            'currency' => $settings->default_currency,
            'decimal_places' => $settings->default_decimal_places,
            'formatting' => $settings->resolvedFormatting(),
            'tax_mode' => $settings->default_tax_mode,
            'default_tax_rate' => $settings->default_tax_rate,
            'invoice_discount_type' => null,
            'invoice_discount_value' => null,
            'discount_applies' => DiscountApplies::BeforeTax,
            'extra_charges' => [],
            'sender_details' => InvoiceResource::senderWithLogo($settings->sender_details ?? [], $user->id),
            'recipient_details' => [],
            'name' => null,
            'contact_id' => null,
            'reference_number' => null,
            'purchase_order_number' => null,
            'payment_terms' => $settings->default_payment_terms,
            'introduction' => null,
            'notes' => $settings->default_notes,
            'terms' => $settings->default_terms,
            'payment_instructions' => $settings->default_payment_instructions,
            'footer_text' => $settings->default_footer_text,
            'hidden_fields' => [],
            'items' => [],
            'layout_config' => $template?->layout_config ?? LayoutSpec::defaultLayout(),
            'template_id' => $template?->id,
        ]]);
    }
}
