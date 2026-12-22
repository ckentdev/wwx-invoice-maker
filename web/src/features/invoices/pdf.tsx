import { Download, Printer } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { api, apiUrl, errorMessage } from '@/lib/api'

interface PdfLinks {
  url: string
  download_url: string
  filename: string
}

/** Short-lived signed links to a freshly rendered PDF of the saved invoice. */
function requestPdfLinks(invoiceId: number): Promise<PdfLinks> {
  return api.post<{ data: PdfLinks }>(`/invoices/${invoiceId}/pdf`).then((response) => response.data)
}

function downloadFile(url: string, filename: string): void {
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/** Print through a hidden frame; where the browser refuses (e.g. a cross-origin API), open the PDF instead. */
function printPdf(url: string): Promise<void> {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
    frame.src = url
    frame.onload = () => {
      try {
        frame.contentWindow?.focus()
        frame.contentWindow?.print()
      } catch {
        window.open(url, '_blank', 'noopener')
      }
      window.setTimeout(() => frame.remove(), 60_000)
      resolve()
    }
    document.body.appendChild(frame)
  })
}

type PdfAction = 'preview' | 'download' | 'print'

/**
 * Preview, download and print an invoice's PDF. `prepare` runs first and returns the invoice id to export (the
 * editor uses it to save pending changes so the PDF always matches what is on screen).
 */
export function useInvoicePdf() {
  const [busy, setBusy] = useState<PdfAction | null>(null)
  const [preview, setPreview] = useState<{ url: string; downloadUrl: string; filename: string; title: string } | null>(null)

  const run = async (action: PdfAction, prepare: () => Promise<number | null> | number | null, title: string) => {
    setBusy(action)
    try {
      const id = await prepare()
      if (id === null) return
      const links = await requestPdfLinks(id)
      const url = apiUrl(links.url)!
      const downloadUrl = apiUrl(links.download_url)!
      if (action === 'preview') setPreview({ url, downloadUrl, filename: links.filename, title })
      if (action === 'download') downloadFile(downloadUrl, links.filename)
      if (action === 'print') await printPdf(url)
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const dialog = (
    <Dialog
      open={preview !== null}
      onOpenChange={(open) => !open && setPreview(null)}
      title={preview ? `${preview.title} — PDF` : 'PDF'}
      description="This is the exact file that downloads and prints."
      size="lg"
      footer={
        preview && (
          <>
            <Button onClick={() => void printPdf(preview.url)}>
              <Printer aria-hidden />
              Print
            </Button>
            <Button variant="primary" onClick={() => downloadFile(preview.downloadUrl, preview.filename)}>
              <Download aria-hidden />
              Download
            </Button>
          </>
        )
      }
    >
      {preview && <iframe title={`${preview.title} PDF preview`} src={preview.url} className="h-[60vh] w-full rounded-md border border-border bg-canvas" />}
    </Dialog>
  )

  return { busy, run, dialog }
}
