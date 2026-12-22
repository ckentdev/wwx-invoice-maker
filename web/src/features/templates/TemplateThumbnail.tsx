import { useMemo } from 'react'
import { PX_PER_MM } from '@/features/designer/geometry'
import { InvoiceDocument } from '@/features/designer/InvoiceDocument'
import { pageDimensions, type Layout } from '@/features/designer/spec'
import { sampleDocumentData } from './sample'

/** The first page of a layout filled with the sample invoice, scaled to `width` pixels. Not interactive. */
export function TemplateThumbnail({ layout, width }: { layout: Layout; width: number }) {
  const data = useMemo(() => sampleDocumentData(layout), [layout])
  const page = pageDimensions(layout.page)
  const zoom = width / (page.width * PX_PER_MM)

  return (
    <div aria-hidden className="pointer-events-none overflow-hidden select-none" style={{ width, height: Math.round(page.height * PX_PER_MM * zoom) }}>
      <InvoiceDocument layout={layout} data={data} editing={false} zoom={zoom} className="[&_.invoice-page]:shadow-none [&>div:last-child]:gap-0" />
    </div>
  )
}
