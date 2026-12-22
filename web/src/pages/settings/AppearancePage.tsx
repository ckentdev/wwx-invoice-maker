import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAuth, type AccountTheme } from '@/auth/AuthProvider'
import { BrandPicker, ModePicker } from '@/components/brand/BrandPicker'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { api, errorMessage } from '@/lib/api'
import { applyBrand, type BrandTheme } from '@/lib/brand'
import { setDefaultTheme, type Theme } from '@/lib/theme'

export function AppearancePage() {
  const { user } = useAuth()
  if (!user) return null
  return <AppearanceForm key={user.id} saved={user.theme} />
}

function AppearanceForm({ saved }: { saved: AccountTheme }) {
  const { refresh } = useAuth()
  const savedBrand: BrandTheme = { brand: saved.brand, custom_color: saved.custom_color }
  const [brand, setBrand] = useState<BrandTheme>(savedBrand)
  const [mode, setMode] = useState<Theme>(saved.mode)
  const changed = brand.brand !== saved.brand || (brand.brand === 'custom' && brand.custom_color !== saved.custom_color) || mode !== saved.mode

  // Live preview; leaving without saving restores the saved theme.
  useEffect(() => {
    applyBrand(brand)
    setDefaultTheme(mode)
  }, [brand, mode])
  useEffect(
    () => () => {
      applyBrand({ brand: saved.brand, custom_color: saved.custom_color })
      setDefaultTheme(saved.mode)
    },
    [saved.brand, saved.custom_color, saved.mode],
  )

  const save = useMutation({
    mutationFn: () => api.patch('/me/appearance', { brand: brand.brand, custom_color: brand.custom_color, mode }),
    onSuccess: async () => {
      await refresh()
      toast.success('Appearance saved')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  return (
    <div className="w-full space-y-4">
      <div>
        <h1 className="text-headline-lg">Appearance</h1>
        <p className="mt-1 text-body-md text-text-muted">How the app looks for your account. Changes preview as you pick them. This does not change your invoice designs.</p>
      </div>

      <Card>
        <CardHeader title="Theme" actions={changed ? <Badge tone="warning">Unsaved</Badge> : undefined} />
        <div className="space-y-5 p-5">
          <div>
            <p className="mb-2 text-label-md">Brand color</p>
            <BrandPicker value={brand} onChange={setBrand} />
          </div>
          <div>
            <p className="mb-2 text-label-md">Default mode</p>
            <ModePicker value={mode} onChange={setMode} />
            <p className="mt-1.5 text-body-sm text-text-muted">Used until you pick light or dark on this device from the account menu.</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              disabled={!changed}
              onClick={() => {
                setBrand(savedBrand)
                setMode(saved.mode)
              }}
            >
              Reset
            </Button>
            <Button variant="primary" loading={save.isPending} disabled={!changed} onClick={() => save.mutate()}>
              Save theme
            </Button>
          </div>
        </div>
      </Card>
    </div>
  )
}
