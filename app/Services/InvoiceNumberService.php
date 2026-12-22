<?php

namespace App\Services;

use App\Enums\NumberResetPeriod;
use App\Enums\NumberSegment;
use App\Models\Invoice;
use App\Models\InvoiceNumberSequence;
use App\Models\InvoiceNumberSetting;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Formats, previews and allocates automatic invoice numbers.
 *
 * Allocation locks the user's sequence row for the numbering period (SELECT … FOR UPDATE), so concurrent
 * requests take turns; it skips any number already used, including manual and deleted invoices. The unique
 * index on invoices (user_id, invoice_number) remains the final guard.
 */
class InvoiceNumberService
{
    /**
     * How far allocation will skip over taken numbers before giving up.
     */
    private const MAX_SKIPS = 10000;

    /**
     * The user's numbering settings, or unsaved defaults.
     */
    public function settingsFor(User $user): InvoiceNumberSetting
    {
        return $user->invoiceNumberSetting()->firstOrNew();
    }

    public function format(InvoiceNumberSetting $settings, int $number, CarbonInterface $date): string
    {
        $parts = array_filter([
            $settings->prefix,
            match ($settings->segment) {
                NumberSegment::Year => $date->format('Y'),
                NumberSegment::YearMonth => $date->format('Ym'),
                NumberSegment::None => null,
            },
            str_pad((string) $number, $settings->padding_length, '0', STR_PAD_LEFT),
            $settings->suffix,
        ], fn (?string $part): bool => $part !== null && $part !== '');

        return implode($settings->separator ?? '', $parts);
    }

    /**
     * The counter an invoice dated $date draws from: one for all time, per year, or per month.
     */
    public function periodKey(InvoiceNumberSetting $settings, CarbonInterface $date): string
    {
        return match ($settings->reset_period) {
            NumberResetPeriod::Never => 'all',
            NumberResetPeriod::Yearly => $date->format('Y'),
            NumberResetPeriod::Monthly => $date->format('Y-m'),
        };
    }

    /**
     * The number the period's counter will try next (taken numbers are still skipped at allocation).
     */
    public function nextNumber(User $user, InvoiceNumberSetting $settings, CarbonInterface $date): int
    {
        $sequence = InvoiceNumberSequence::whereBelongsTo($user)->where('period_key', $this->periodKey($settings, $date))->first();

        return $sequence?->next_number ?? $settings->start_number;
    }

    /**
     * Set the period's counter, e.g. to continue numbering from another system.
     */
    public function setNextNumber(User $user, InvoiceNumberSetting $settings, int $next, CarbonInterface $date): void
    {
        $sequence = InvoiceNumberSequence::whereBelongsTo($user)
            ->firstOrNew(['period_key' => $this->periodKey($settings, $date)]);

        $sequence->forceFill(['user_id' => $user->id, 'next_number' => $next])->save();
    }

    /**
     * The number the next invoice would receive, without reserving it. Pass unsaved settings to preview a change.
     */
    public function preview(User $user, CarbonInterface $date, ?InvoiceNumberSetting $settings = null): string
    {
        $settings ??= $this->settingsFor($user);

        return $this->firstFree($user, $settings, $this->nextNumber($user, $settings, $date), $date)[1];
    }

    /**
     * Create the period's counter row if it is missing. Call it before opening the transaction that allocates:
     * inserting inside that transaction takes a shared lock that concurrent allocators then both try to upgrade,
     * which MySQL resolves as a deadlock.
     */
    public function ensureSequence(User $user, CarbonInterface $date): void
    {
        $settings = $this->settingsFor($user);

        InvoiceNumberSequence::query()->insertOrIgnore([
            'user_id' => $user->id,
            'period_key' => $this->periodKey($settings, $date),
            'next_number' => $settings->start_number,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /**
     * Reserve and return the next free number. Runs in its own transaction, or joins the caller's so the lock
     * is held until the invoice row is committed. Callers inside a transaction should call
     * {@see self::ensureSequence()} first.
     */
    public function allocate(User $user, CarbonInterface $date): string
    {
        if (DB::transactionLevel() === 0) {
            $this->ensureSequence($user, $date);
        }

        return DB::transaction(function () use ($user, $date): string {
            $settings = $this->settingsFor($user);
            $period = $this->periodKey($settings, $date);

            $sequence = $this->lockSequence($user, $period);
            if ($sequence === null) {
                // Not prepared by the caller: create it now (safe, but may deadlock under heavy concurrency).
                $this->ensureSequence($user, $date);
                $sequence = $this->lockSequence($user, $period) ?? throw new RuntimeException('The invoice number counter could not be created.');
            }

            [$number, $formatted] = $this->firstFree($user, $settings, $sequence->next_number, $date);

            $sequence->update(['next_number' => $number + 1]);

            return $formatted;
        });
    }

    private function lockSequence(User $user, string $period): ?InvoiceNumberSequence
    {
        return InvoiceNumberSequence::whereBelongsTo($user)->where('period_key', $period)->lockForUpdate()->first();
    }

    /**
     * @return array{int, string}
     */
    private function firstFree(User $user, InvoiceNumberSetting $settings, int $number, CarbonInterface $date): array
    {
        for ($skips = 0; $skips <= self::MAX_SKIPS; $skips++, $number++) {
            $formatted = $this->format($settings, $number, $date);

            if (! Invoice::withTrashed()->whereBelongsTo($user)->where('invoice_number', $formatted)->exists()) {
                return [$number, $formatted];
            }
        }

        throw new RuntimeException('No free invoice number was found. Check the numbering settings.');
    }
}
