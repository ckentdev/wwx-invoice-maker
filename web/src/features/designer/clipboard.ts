// What copying an element puts on the system clipboard: the text it shows on the invoice.
import type { DocumentData } from './document-data'
import { fixedLabel, type BlockElement } from './spec'

export function elementText(element: BlockElement, data: DocumentData): string {
  const props = element.props
  switch (element.type) {
    case 'custom_text':
      return props.text ?? ''
    case 'business_name':
      return data.businessName
    case 'invoice_title':
      return data.title ?? ''
    case 'invoice_number':
      return data.invoiceNumber
    case 'invoice_date':
      return data.invoiceDate
    case 'due_date':
      return data.dueDate ?? ''
    case 'sender':
      return data.senderLines.join('\n')
    case 'recipient':
      return data.recipientLines.join('\n')
    case 'reference':
      return data.reference.map((row) => `${fixedLabel('reference', props, row.key)}: ${row.value}`).join('\n')
    case 'introduction':
      return data.introduction ?? ''
    case 'notes':
      return data.notes ?? ''
    case 'payment_instructions':
      return data.paymentInstructions ?? ''
    case 'terms':
      return data.terms ?? ''
    case 'footer_text':
      return data.footerText ?? ''
    case 'signature':
      return props.label ?? ''
    default:
      return ''
  }
}
