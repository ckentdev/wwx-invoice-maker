import { ImageUp, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { apiUrl, errorMessage } from '@/lib/api'
import { uploadLogo } from './api'

const MAX_BYTES = 2 * 1024 * 1024
const ACCEPTED = ['image/png', 'image/jpeg', 'image/svg+xml']

export interface LogoValue {
  logo_asset_id: number | null
  logo_url: string | null
}

/**
 * Upload, preview, replace or remove a logo. The server re-encodes PNG/JPG and sanitizes SVG before storing it;
 * the preview shows the stored result on a checkerboard so transparency is visible.
 */
export function LogoField({ value, onChange }: { value: LogoValue; onChange: (value: LogoValue) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const src = apiUrl(value.logo_url)

  const pick = async (file: File) => {
    if (!ACCEPTED.includes(file.type)) {
      toast.error('Choose a PNG, JPG or SVG image.')
      return
    }
    if (file.size > MAX_BYTES) {
      toast.error('The logo must be 2 MB or smaller.')
      return
    }
    setUploading(true)
    try {
      const asset = await uploadLogo(file)
      onChange({ logo_asset_id: asset.id, logo_url: asset.url })
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div
        className="grid h-16 w-36 shrink-0 place-items-center overflow-hidden rounded-md border border-border"
        style={{ backgroundImage: 'repeating-conic-gradient(var(--color-surface-hover) 0% 25%, var(--color-surface) 0% 50%)', backgroundSize: '12px 12px' }}
      >
        {src ? <img src={src} alt="Logo preview" className="max-h-full max-w-full object-contain p-1.5" /> : <span className="text-body-sm text-text-muted">No logo</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={uploading} onClick={() => input.current?.click()}>
          <ImageUp aria-hidden />
          {src ? 'Replace' : 'Upload logo'}
        </Button>
        {src && (
          <Button size="sm" variant="ghost" onClick={() => onChange({ logo_asset_id: null, logo_url: null })}>
            <Trash2 aria-hidden />
            Remove
          </Button>
        )}
      </div>
      <p className="w-full text-body-sm text-text-muted">PNG, JPG or SVG, up to 2 MB.</p>
      <input
        ref={input}
        type="file"
        accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void pick(file)
        }}
      />
    </div>
  )
}
