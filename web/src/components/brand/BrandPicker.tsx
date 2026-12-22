import { AlertTriangle, Check, Monitor, Moon, Pipette, Sun } from 'lucide-react'
import { useState } from 'react'
import { Input } from '@/components/ui/form'
import { Segmented } from '@/components/ui/menu'
import { BRANDS, DEFAULT_CUSTOM, derive, isHex, readability, type Brand, type BrandTheme, type Preset } from '@/lib/brand'
import { isDark, type Theme } from '@/lib/theme'
import { cn } from '@/lib/utils'

/** Presets plus a custom color. Selecting "Custom" reveals a color picker and hex field. */
export function BrandPicker({ value, onChange }: { value: BrandTheme; onChange: (value: BrandTheme) => void }) {
  const dark = isDark()
  const custom = value.custom_color && isHex(value.custom_color) ? value.custom_color : DEFAULT_CUSTOM
  const [draft, setDraft] = useState(custom)
  const customShades = derive(custom)

  const swatch = (key: Brand, label: string, color: string, on: string) => {
    const selected = key === value.brand
    return (
      <button
        key={key}
        type="button"
        role="radio"
        aria-checked={selected}
        onClick={() => onChange({ brand: key, custom_color: value.custom_color ?? (key === 'custom' ? custom : null) })}
        className={cn('flex flex-col items-center gap-1.5 rounded-lg p-1.5 text-xs font-medium text-text-muted hover:bg-surface-hover', selected && 'text-text')}
      >
        <span
          className={cn('grid size-10 place-items-center rounded-full ring-offset-2 ring-offset-surface', selected && 'ring-2')}
          style={{ backgroundColor: color, ...(selected ? { ['--tw-ring-color' as string]: color } : {}) }}
        >
          {selected ? <Check className="size-4" style={{ color: on }} aria-hidden /> : key === 'custom' && <Pipette className="size-4" style={{ color: on }} aria-hidden />}
        </span>
        {label}
      </button>
    )
  }

  const setCustom = (hex: string) => {
    setDraft(hex)
    if (isHex(hex)) onChange({ brand: 'custom', custom_color: hex.toLowerCase() })
  }
  const check = readability(custom)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Brand color">
        {(Object.keys(BRANDS) as Preset[]).map((key) => {
          const set = dark ? BRANDS[key].dark : BRANDS[key].light
          return swatch(key, BRANDS[key].label, set.accent, set.on)
        })}
        {swatch('custom', 'Custom', dark ? customShades.dark.accent : customShades.light.accent, dark ? customShades.dark.on : customShades.light.on)}
      </div>
      {value.brand === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
          <label className="relative grid size-9 cursor-pointer place-items-center overflow-hidden rounded-md border border-border" style={{ backgroundColor: custom }} title="Pick a color">
            <input type="color" value={custom} onChange={(e) => setCustom(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Pick a custom color" />
          </label>
          <Input
            value={draft}
            onChange={(e) => {
              const next = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`
              setCustom(next.slice(0, 7))
            }}
            className="w-28 font-mono"
            aria-label="Hex color"
            maxLength={7}
            spellCheck={false}
          />
          <div className="flex items-center gap-1.5" aria-label="Derived shades">
            {[customShades.light.accent, customShades.light.hover, customShades.light.soft, customShades.dark.accent, customShades.dark.soft].map((shade, i) => (
              <span key={i} className="size-5 rounded border border-border" style={{ backgroundColor: shade }} title={shade} />
            ))}
          </div>
          {!isHex(draft) ? (
            <span className="text-xs text-danger">Use a 6-digit hex color, such as #e4572e.</span>
          ) : (
            !check.ok && (
              <span className="inline-flex items-center gap-1 text-xs text-warning">
                <AlertTriangle className="size-3.5" aria-hidden />
                Low contrast ({check.ratio}:1). Buttons and links may be hard to read; pick a darker color.
              </span>
            )
          )}
        </div>
      )}
    </div>
  )
}

export function ModePicker({ value, onChange }: { value: Theme; onChange: (mode: Theme) => void }) {
  return (
    <Segmented
      value={value}
      onChange={onChange}
      options={[
        { value: 'system', label: 'System', icon: <Monitor aria-hidden /> },
        { value: 'light', label: 'Light', icon: <Sun aria-hidden /> },
        { value: 'dark', label: 'Dark', icon: <Moon aria-hidden /> },
      ]}
    />
  )
}
