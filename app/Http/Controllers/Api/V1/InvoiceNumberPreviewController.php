<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\PreviewInvoiceNumberRequest;
use App\Services\InvoiceNumberService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Carbon;

class InvoiceNumberPreviewController extends Controller
{
    /**
     * The number the next invoice would receive, optionally with unsaved format changes. Nothing is reserved.
     */
    public function __invoke(PreviewInvoiceNumberRequest $request, InvoiceNumberService $numbers): JsonResponse
    {
        $user = $request->user();
        $settings = $numbers->settingsFor($user)->fill($request->safe()->except('invoice_date'));
        $date = Carbon::parse($request->validated('invoice_date') ?? now()->toDateString());

        return response()->json(['data' => ['invoice_number' => $numbers->preview($user, $date, $settings)]]);
    }
}
