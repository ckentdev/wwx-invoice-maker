import { ArrowDown, ArrowUp, Copy, ListPlus, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { FieldError, Input, Select, Textarea } from '@/components/ui/form'
import { DropdownMenu, MenuItem, MenuSeparator } from '@/components/ui/menu'
import type { CalcResult } from '@/lib/invoice-calc'
import { formatMoney, type Formatting } from '@/lib/format'
import { cn } from '@/lib/utils'
import { DecimalInput, HideToggle, Section } from './fields'
import { emptyItem, type InvoiceFormValues } from './form'

const MAX_ITEMS = 500

// One grid for both layouts: labelled cards when the section is narrow, a table row from 56rem up.
const row = 'grid grid-cols-6 gap-2 @4xl:grid-cols-[minmax(0,1fr)_96px_84px_76px_116px_164px_76px_116px_36px] @4xl:items-start @4xl:gap-2'
const cellLabel = 'mb-1 block text-xs font-medium text-text-muted @4xl:sr-only'

export function LineItemsEditor({ lines, currency, places, formatting, defaultTaxRate }: { lines: CalcResult['lines']; currency: string; places: number; formatting: Formatting; defaultTaxRate: string }) {
  const {
    control,
    register,
    getValues,
    setFocus,
    formState: { errors },
  } = useFormContext<InvoiceFormValues>()
  const { fields, insert, remove, move } = useFieldArray({ control, name: 'items' })
  const items = useWatch({ control, name: 'items' })
  const full = fields.length >= MAX_ITEMS

  const addAt = (index: number) => {
    insert(index, emptyItem(defaultTaxRate), { shouldFocus: false })
    window.requestAnimationFrame(() => setFocus(`items.${index}.description`))
  }

  // Enter in the last row starts a new line; Shift+Enter keeps its usual meaning in the description.
  const onKeyDown = (index: number) => (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || index !== fields.length - 1 || full) return
    event.preventDefault()
    addAt(fields.length)
  }

  const itemErrors = errors.items

  return (
    <Section
      title="Line items"
      meta={`${fields.length} ${fields.length === 1 ? 'line' : 'lines'}`}
      actions={
        <Button size="sm" disabled={full} onClick={() => addAt(fields.length)}>
          <Plus aria-hidden />
          Add item
        </Button>
      }
    >
      <div className="@container">
        {/* Column headings for sighted users (each cell has its own label); the hide toggles stay reachable. */}
        <div className={cn(row, 'hidden border-b border-border pb-2 text-xs font-medium text-text-muted @4xl:grid')}>
          <span aria-hidden>Description</span>
          <span className="inline-flex items-center">
            <span aria-hidden>Code</span>
            <HideToggle field="items.item_code" label="Item code column" />
          </span>
          <span className="text-right" aria-hidden>Qty</span>
          <span className="inline-flex items-center">
            <span aria-hidden>Unit</span>
            <HideToggle field="items.unit" label="Unit column" />
          </span>
          <span className="text-right" aria-hidden>Unit price</span>
          <span className="inline-flex items-center">
            <span aria-hidden>Discount</span>
            <HideToggle field="items.discount" label="Discount column" />
          </span>
          <span className="inline-flex items-center justify-end">
            <span aria-hidden>Tax %</span>
            <HideToggle field="items.tax" label="Tax column" />
          </span>
          <span className="text-right" aria-hidden>Amount</span>
          <span />
        </div>

        {fields.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-body-md text-text-muted">No line items yet.</p>
            <Button className="mt-3" onClick={() => addAt(0)}>
              <Plus aria-hidden />
              Add the first item
            </Button>
          </div>
        ) : (
          <ol className="divide-y divide-border">
            {fields.map((field, index) => {
              const error = itemErrors?.[index]
              const discountType = items[index]?.discount_type
              return (
                <li key={field.id} className={cn(row, 'py-3')} aria-label={`Line ${index + 1}`}>
                  <div className="col-span-6 @4xl:col-span-1">
                    <label className={cellLabel} htmlFor={`item-${field.id}-description`}>
                      Description
                    </label>
                    <Textarea
                      id={`item-${field.id}-description`}
                      rows={1}
                      className="min-h-control resize-y py-1.5"
                      placeholder="What you provided"
                      aria-invalid={error?.description ? true : undefined}
                      onKeyDown={onKeyDown(index)}
                      {...register(`items.${index}.description`)}
                    />
                    {error?.description && <FieldError>{error.description.message}</FieldError>}
                  </div>
                  <div className="col-span-3 @4xl:col-span-1">
                    <label className={cellLabel} htmlFor={`item-${field.id}-code`}>
                      Code
                    </label>
                    <Input id={`item-${field.id}-code`} autoComplete="off" onKeyDown={onKeyDown(index)} {...register(`items.${index}.item_code`)} />
                  </div>
                  <div className="col-span-2 @4xl:col-span-1">
                    <label className={cellLabel} htmlFor={`item-${field.id}-quantity`}>
                      Qty
                    </label>
                    <DecimalInput id={`item-${field.id}-quantity`} aria-invalid={error?.quantity ? true : undefined} onKeyDown={onKeyDown(index)} {...register(`items.${index}.quantity`)} />
                  </div>
                  <div className="col-span-1 @4xl:col-span-1">
                    <label className={cellLabel} htmlFor={`item-${field.id}-unit`}>
                      Unit
                    </label>
                    <Input id={`item-${field.id}-unit`} placeholder="hrs" autoComplete="off" onKeyDown={onKeyDown(index)} {...register(`items.${index}.unit`)} />
                  </div>
                  <div className="col-span-3 @4xl:col-span-1">
                    <label className={cellLabel} htmlFor={`item-${field.id}-price`}>
                      Unit price
                    </label>
                    <DecimalInput id={`item-${field.id}-price`} placeholder="0" aria-invalid={error?.unit_price ? true : undefined} onKeyDown={onKeyDown(index)} {...register(`items.${index}.unit_price`)} />
                  </div>
                  <div className="col-span-4 @4xl:col-span-1">
                    <label className={cellLabel} htmlFor={`item-${field.id}-discount`}>
                      Discount
                    </label>
                    <div className="flex gap-1">
                      <Select aria-label={`Line ${index + 1} discount type`} className="w-[72px] px-2 pr-6" {...register(`items.${index}.discount_type`)}>
                        <option value="">—</option>
                        <option value="percent">%</option>
                        <option value="fixed">{currency}</option>
                      </Select>
                      <DecimalInput
                        id={`item-${field.id}-discount`}
                        disabled={!discountType}
                        aria-invalid={error?.discount_value ? true : undefined}
                        onKeyDown={onKeyDown(index)}
                        {...register(`items.${index}.discount_value`)}
                      />
                    </div>
                  </div>
                  <div className="col-span-2 @4xl:col-span-1">
                    <label className={cellLabel} htmlFor={`item-${field.id}-tax`}>
                      Tax %
                    </label>
                    <DecimalInput id={`item-${field.id}-tax`} placeholder="0" aria-invalid={error?.tax_rate ? true : undefined} onKeyDown={onKeyDown(index)} {...register(`items.${index}.tax_rate`)} />
                  </div>
                  <div className="col-span-4 flex flex-col justify-center @4xl:col-span-1 @4xl:h-control @4xl:items-end">
                    <span className={cellLabel}>Amount</span>
                    <span className="text-body-md font-medium tabular-nums @4xl:text-right" aria-live="polite">
                      {formatMoney(lines[index]?.line_total ?? '0', currency, places, formatting)}
                    </span>
                  </div>
                  <div className="col-span-2 flex items-end justify-end @4xl:col-span-1 @4xl:items-start">
                    <DropdownMenu
                      align="end"
                      trigger={
                        <Button size="icon" variant="ghost" aria-label={`Line ${index + 1} actions`} title="Line actions">
                          <MoreHorizontal />
                        </Button>
                      }
                    >
                      <MenuItem icon={<ListPlus />} disabled={full} onSelect={() => addAt(index)}>
                        Insert above
                      </MenuItem>
                      <MenuItem icon={<ListPlus />} disabled={full} onSelect={() => addAt(index + 1)}>
                        Insert below
                      </MenuItem>
                      <MenuItem icon={<Copy />} disabled={full} onSelect={() => insert(index + 1, { ...getValues(`items.${index}`) })}>
                        Duplicate
                      </MenuItem>
                      <MenuSeparator />
                      <MenuItem icon={<ArrowUp />} disabled={index === 0} onSelect={() => move(index, index - 1)}>
                        Move up
                      </MenuItem>
                      <MenuItem icon={<ArrowDown />} disabled={index === fields.length - 1} onSelect={() => move(index, index + 1)}>
                        Move down
                      </MenuItem>
                      <MenuSeparator />
                      <MenuItem icon={<Trash2 />} danger onSelect={() => remove(index)}>
                        Delete line
                      </MenuItem>
                    </DropdownMenu>
                  </div>
                  {(error?.quantity || error?.unit_price || error?.discount_value || error?.tax_rate) && (
                    <div className="col-span-6 @4xl:col-span-9">
                      <FieldError>{error.quantity?.message ?? error.unit_price?.message ?? error.discount_value?.message ?? error.tax_rate?.message}</FieldError>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </div>

      {fields.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <Button size="sm" variant="ghost" disabled={full} onClick={() => addAt(fields.length)}>
            <Plus aria-hidden />
            Add item
          </Button>
          <p className="text-body-sm text-text-muted">Press Enter in the last line to add another.</p>
        </div>
      )}
      {itemErrors?.root?.message && <FieldError>{itemErrors.root.message}</FieldError>}
      {itemErrors?.message && <FieldError>{itemErrors.message}</FieldError>}
    </Section>
  )
}
