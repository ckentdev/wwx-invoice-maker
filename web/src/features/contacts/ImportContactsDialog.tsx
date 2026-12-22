import { Download, FileSpreadsheet } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { InlineAlert } from '@/components/ui/feedback'
import { ApiError, errorMessage } from '@/lib/api'
import { useImportContacts } from './api'
import type { ImportResult } from './types'

const SAMPLE = 'name,company,email,additional_emails,phone,address,city,region,postal_code,country,tax_id,currency,payment_terms,notes\n' + 'Ada Lovelace,Analytical Engines,ada@example.com,accounts@example.com,+63 900 000 0000,21 Engine Way,Cagayan de Oro,Misamis Oriental,9000,Philippines,,PHP,Net 30,\n'

const STATUS: Record<ImportResult['rows'][number]['status'], { label: string; tone: 'success' | 'danger' | 'warning' }> = {
  valid: { label: 'Ready', tone: 'success' },
  invalid: { label: 'Has errors', tone: 'danger' },
  duplicate: { label: 'Already exists', tone: 'warning' },
}

/**
 * Import contacts from a CSV file: every row is checked first and shown with its result; only the rows marked
 * ready are imported. Rows with errors and duplicates are skipped.
 */
export function ImportContactsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const importer = useImportContacts()
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const reset = () => {
    setFile(null)
    setResult(null)
    setError(null)
    setDone(false)
    if (input.current) input.current.value = ''
  }
  const close = (next: boolean) => {
    if (!next) reset()
    onOpenChange(next)
  }

  const run = (chosen: File, mode: 'preview' | 'import') => {
    setError(null)
    importer.mutate(
      { file: chosen, mode },
      {
        onSuccess: (data) => {
          setResult(data)
          if (mode === 'import') {
            setDone(true)
            toast.success(`${data.summary.created} ${data.summary.created === 1 ? 'contact' : 'contacts'} imported`)
          }
        },
        onError: (failure) => {
          setResult(null)
          setError(failure instanceof ApiError && failure.isValidation ? (failure.errors.file?.[0] ?? failure.message) : errorMessage(failure))
        },
      },
    )
  }

  const downloadSample = () => {
    const url = URL.createObjectURL(new Blob([SAMPLE], { type: 'text/csv' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'contacts-sample.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const summary = result?.summary
  return (
    <Dialog
      open={open}
      onOpenChange={close}
      size="lg"
      title="Import contacts"
      description="Upload a CSV file with a heading row. Every row is checked before anything is saved."
      footer={
        done ? (
          <Button variant="primary" onClick={() => close(false)}>
            Done
          </Button>
        ) : (
          <>
            <Button onClick={() => close(false)}>Cancel</Button>
            <Button variant="primary" disabled={!file || !summary || summary.valid === 0} loading={importer.isPending && result !== null} onClick={() => file && run(file, 'import')}>
              {summary ? `Import ${summary.valid} ${summary.valid === 1 ? 'contact' : 'contacts'}` : 'Import'}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {!done && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={input}
              type="file"
              accept=".csv,text/csv"
              aria-label="CSV file"
              className="sr-only"
              onChange={(event) => {
                const chosen = event.target.files?.[0] ?? null
                setFile(chosen)
                setDone(false)
                if (chosen) run(chosen, 'preview')
              }}
            />
            <Button loading={importer.isPending && result === null} onClick={() => input.current?.click()}>
              <FileSpreadsheet aria-hidden />
              {file ? 'Choose another file' : 'Choose CSV file'}
            </Button>
            {file && <span className="truncate text-body-sm text-text-muted">{file.name}</span>}
            <Button variant="link" size="sm" className="ml-auto" onClick={downloadSample}>
              <Download aria-hidden />
              Sample file
            </Button>
          </div>
        )}
        {!file && !done && (
          <p className="text-body-sm text-text-muted">
            Recognised columns include name, first name, last name, company, email, additional emails (separated by “;”), phone, address, city, state, postal code, country, tax ID, currency, payment terms and notes. Up to 1,000 rows.
          </p>
        )}
        {error && <InlineAlert tone="danger">{error}</InlineAlert>}

        {result && summary && (
          <>
            <p role="status" className="text-body-md">
              {done ? (
                <>
                  <strong>{summary.created}</strong> imported
                </>
              ) : (
                <>
                  <strong>{summary.valid}</strong> ready to import
                </>
              )}
              {summary.invalid > 0 && <>, {summary.invalid} with errors</>}
              {summary.duplicate > 0 && <>, {summary.duplicate} already in your contacts</>}
              {summary.invalid + summary.duplicate > 0 && <span className="text-text-muted"> (skipped)</span>}.
            </p>
            {result.ignored_columns.length > 0 && <p className="text-body-sm text-text-muted">Columns not used: {result.ignored_columns.join(', ')}.</p>}
            <div tabIndex={0} role="region" aria-label="Rows in the file" className="scrollbar-thin max-h-72 overflow-auto rounded-md border border-border focus-visible:outline-2 focus-visible:outline-primary">
              <table className="w-full text-body-sm">
                <thead className="sticky top-0 bg-surface text-left text-xs text-text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Row</th>
                    <th className="px-3 py-2 font-medium">Contact</th>
                    <th className="px-3 py-2 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {result.rows.map((row) => (
                    <tr key={row.row} className="align-top">
                      <td className="px-3 py-2 tabular-nums text-text-muted">{row.row}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{row.display_name || <span className="text-text-muted">No name</span>}</div>
                        {row.email && <div className="text-text-muted">{row.email}</div>}
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={STATUS[row.status].tone}>{STATUS[row.status].label}</Badge>
                        {row.errors.map((message) => (
                          <div key={message} className="mt-1 text-text-muted">
                            {message}
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}
