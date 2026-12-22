import { Check, PenLine } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/form'
import { buildTotals, totalsLabel, type TotalsRow } from '@/features/designer/document-data'
import { SPEC, type ElementProps, type FixedLabel } from '@/features/designer/spec'
import type { CalcResult } from '@/lib/invoice-calc'
import { formatMoney, type Formatting } from '@/lib/format'
import { cn } from '@/lib/utils'

const labelKey = (row: TotalsRow) => `label${row.kind[0].toUpperCase()}${row.kind.slice(1)}` as FixedLabel

/**
 * The live breakdown, worded like the printed invoice. These figures are a preview using the same rules as the
 * server, which recalculates and stores the authoritative totals on save. The wording belongs to the invoice's
 * totals element, so renaming here and in the designer are the same change; `onRename` is absent when the design
 * has no totals element.
 */
export function TotalsCard({
  result,
  currency,
  places,
  formatting,
  labels,
  onRename,
}: {
  result: CalcResult
  currency: string
  places: number
  formatting: Formatting
  labels: ElementProps
  onRename?: (key: FixedLabel, value: string) => void
}) {
  const [renaming, setRenaming] = useState(false)
  const money = (value: string) => formatMoney(value, currency, places, formatting)
  const rows = buildTotals(result, money, currency, places, { zeroDiscount: false })
  // Each label is edited once, even when several tax rates share it.
  const editable = new Set<FixedLabel>()

  return (
    <Card>
      <CardHeader
        title="Summary"
        meta={currency}
        actions={
          onRename && (
            <Button size="sm" variant="ghost" aria-pressed={renaming} onClick={() => setRenaming(!renaming)}>
              {renaming ? <Check aria-hidden /> : <PenLine aria-hidden />}
              {renaming ? 'Done' : 'Edit labels'}
            </Button>
          )
        }
      />
      <dl className="space-y-2 p-4 text-body-md">
        {rows.map((row) => {
          const key = labelKey(row)
          const strong = row.kind === 'total'
          const first = !editable.has(key)
          editable.add(key)
          return (
            <div
              key={`${row.kind}-${row.rate ?? ''}`}
              className={cn('flex items-center justify-between gap-4', strong && 'border-t border-border pt-3 text-headline-md', row.kind === 'due' && 'font-medium', !strong && row.kind !== 'due' && 'text-text-muted')}
            >
              <dt className="min-w-0 flex-1">
                {renaming && onRename && first ? (
                  <span className="flex items-center gap-1.5">
                    <Input
                      aria-label={`${SPEC.types.totals.defaults?.[key]} label`}
                      className="h-8 text-body-md"
                      maxLength={SPEC.limits.labelLength}
                      placeholder={SPEC.types.totals.defaults?.[key]}
                      defaultValue={labels[key] ?? ''}
                      onBlur={(event) => event.target.value.trim() !== (labels[key] ?? '').trim() && onRename(key, event.target.value.trim())}
                    />
                    {row.kind === 'tax' && <span className="shrink-0 text-body-sm">({row.rate}%)</span>}
                  </span>
                ) : (
                  totalsLabel(row, labels)
                )}
              </dt>
              <dd className="tabular-nums" aria-live={strong ? 'polite' : undefined}>
                {row.value}
              </dd>
            </div>
          )
        })}
      </dl>
      {renaming && <p className="border-t border-border px-4 py-3 text-body-sm text-text-muted">An empty label uses the default wording. The designer and the PDF use the same labels.</p>}
    </Card>
  )
}
