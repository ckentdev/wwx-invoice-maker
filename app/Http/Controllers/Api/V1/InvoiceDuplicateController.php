<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\DuplicateInvoiceRequest;
use App\Http\Resources\InvoiceResource;
use App\Models\Invoice;
use App\Services\InvoiceDuplicator;
use Illuminate\Http\JsonResponse;

class InvoiceDuplicateController extends Controller
{
    /**
     * Copy an invoice into a new, independent draft with a new number. The original is not changed.
     */
    public function store(DuplicateInvoiceRequest $request, Invoice $invoice, InvoiceDuplicator $duplicator): JsonResponse
    {
        $copy = $duplicator->duplicate($invoice, $request->validated('invoice_number'), $request->validated('today'));

        return InvoiceResource::make($copy)->response()->setStatusCode(201);
    }
}
