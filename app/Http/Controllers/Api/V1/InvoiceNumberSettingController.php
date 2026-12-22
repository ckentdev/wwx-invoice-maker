<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateInvoiceNumberSettingsRequest;
use App\Models\InvoiceNumberSetting;
use App\Models\User;
use App\Services\InvoiceNumberService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class InvoiceNumberSettingController extends Controller
{
    public function __construct(private InvoiceNumberService $numbers) {}

    /**
     * The numbering format, the counter for the current period and the number the next invoice will get.
     */
    public function show(Request $request): JsonResponse
    {
        return $this->respond($request->user(), $this->numbers->settingsFor($request->user()));
    }

    /**
     * Save the numbering format. next_number, when sent, moves the current period's counter.
     */
    public function update(UpdateInvoiceNumberSettingsRequest $request): JsonResponse
    {
        $user = $request->user();
        $settings = $this->numbers->settingsFor($user);

        DB::transaction(function () use ($request, $user, $settings): void {
            $settings->fill([
                ...$request->safe()->except('next_number'),
                'prefix' => $request->validated('prefix') ?? '',
                'separator' => $request->validated('separator') ?? '',
            ])->save();

            if ($request->has('next_number')) {
                $this->numbers->setNextNumber($user, $settings, $request->integer('next_number'), now());
            }
        });

        return $this->respond($user, $settings);
    }

    private function respond(User $user, InvoiceNumberSetting $settings): JsonResponse
    {
        return response()->json(['data' => [
            'prefix' => $settings->prefix,
            'separator' => $settings->separator,
            'segment' => $settings->segment,
            'padding_length' => $settings->padding_length,
            'suffix' => $settings->suffix,
            'reset_period' => $settings->reset_period,
            'start_number' => $settings->start_number,
            'next_number' => $this->numbers->nextNumber($user, $settings, now()),
            'next_preview' => $this->numbers->preview($user, now(), $settings),
        ]]);
    }
}
