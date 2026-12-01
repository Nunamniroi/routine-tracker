import { useEffect, useRef, useState, type ReactNode } from 'react'

const P: Record<string, [string, 'f' | 's' | 's3']> = {
  flame: ['M12 2c.8 3.2 4 5.3 5.6 8.4 1.9 3.8-.4 9.6-5.6 9.6s-7.4-4.6-5.8-8.4c.6-1.4 1.6-2.4 2.4-3.1.1 1.6.8 2.8 2 3.3C10.3 8.6 10.8 5 12 2z', 'f'],
  heart: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z', 's'],
  check: ['M5 12.5l4.5 4.5L19 7.5', 's3'],
  sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4', 's'],
  moon: ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z', 's'],
  today: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12.5l2.7 2.7L16 9.8', 's'],
  ban: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.6 5.6l12.8 12.8', 's'],
  stats: ['M5 20V11M12 20V5M19 20v-6', 's'],
  plus: ['M12 5v14M5 12h14', 's'],
  chev: ['M15 6l-6 6 6 6', 's'],
  chevr: ['M9 6l6 6-6 6', 's'],
  chevd: ['M6 9l6 6 6-6', 's'],
  chevu: ['M6 15l6-6 6 6', 's'],
  bell: ['M6 9a6 6 0 1 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9zM10 20.5a2 2 0 0 0 4 0', 's'],
  snow: ['M12 2v20M3.5 7l17 10M3.5 17l17-10', 's'],
  dl: ['M12 4v11M7 10l5 5 5-5M5 20h14', 's'],
  up: ['M12 19V5M6 11l6-6 6 6', 's'],
  x: ['M6 6l12 12M18 6L6 18', 's'],
  sliders: ['M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', 's'],
  undo: ['M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', 's'],
  wifi: ['M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 20h.01', 's'],
  edit: ['M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4', 's'],
  play: ['M8 5.5v13l11-6.5z', 'f'],
  trash: ['M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', 's'],
  gear: ['M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z', 's'],
  star: ['M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.6l-5.3 2.9 1.1-5.9-4.4-4.1 6-.8z', 'f'],
  cal: ['M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7zM4 10h16M8 3v4M16 3v4', 's'],
  trophy: ['M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3', 's'],
}

export function Icon({ name, size = 20, color = 'currentColor', className }: { name: string; size?: number; color?: string; className?: string }) {
  const [d, k] = P[name] ?? P.x
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      {k === 'f'
        ? <path d={d} fill={color} />
        : <path d={d} fill="none" stroke={color} strokeWidth={k === 's3' ? 3 : 2} strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}

let scrollLocks = 0
let savedY = 0
function lockScroll() {
  if (scrollLocks++ === 0) {
    savedY = window.scrollY
    const b = document.body.style
    b.position = 'fixed'; b.top = `-${savedY}px`; b.left = '0'; b.right = '0'
  }
  return () => {
    if (--scrollLocks === 0) {
      const b = document.body.style
      b.position = ''; b.top = ''; b.left = ''; b.right = ''
      window.scrollTo(0, savedY)
    }
  }
}

export function Sheet({ open, onClose, children, title }: { open: boolean; onClose: () => void | boolean | Promise<boolean>; children: ReactNode; title?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    const unlock = lockScroll()
    return () => { window.removeEventListener('keydown', onKey); unlock() }
  }, [open])

  // Свайп вниз: нативні слухачі (passive: false), щоб блокувати прокрутку фону
  useEffect(() => {
    if (!open) return
    const sheet = ref.current, bg = wrap.current
    if (!sheet || !bg) return
    let y0 = 0, x0 = 0, dy = 0, pDy = 0, pT = 0, v = 0, mode: 'idle' | 'drag' | 'scroll' = 'idle', fromHandle = false, raf = 0, closing = false
    const apply = () => {
      raf = 0
      sheet.style.transform = `translateY(${dy}px)`
      bg.style.backgroundColor = `rgba(0,0,0,${0.62 * Math.max(0, 1 - dy / (sheet.offsetHeight || 1))})`
    }
    const start = (e: TouchEvent) => {
      if (closing) return
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0
      fromHandle = !!(e.target as HTMLElement).closest('.sheet-grab, .sheet-top')
      mode = 'idle'
    }
    const move = (e: TouchEvent) => {
      if (closing) { e.preventDefault(); return }
      const d = e.touches[0].clientY - y0
      if (mode === 'idle') {
        if (Math.abs(d) < 6 && Math.abs(e.touches[0].clientX - x0) < 6) return
        const atTop = sheet.scrollTop <= 0
        if (d > 0 && (fromHandle || atTop)) {
          mode = 'drag'; y0 = e.touches[0].clientY; pDy = 0; pT = performance.now(); v = -1
          sheet.style.transition = 'none'; sheet.style.animation = 'none'; bg.style.transition = 'none'
        } else mode = 'scroll'
      }
      if (mode === 'drag') {
        e.preventDefault()
        dy = Math.max(0, e.touches[0].clientY - y0)
        const now = performance.now()
        if (now - pT > 0) { const inst = (dy - pDy) / (now - pT); v = v < 0 ? inst : 0.5 * v + 0.5 * inst }
        pDy = dy; pT = now
        if (!raf) raf = requestAnimationFrame(apply)
      }
    }
    const end = () => {
      if (mode !== 'drag') { mode = 'idle'; return }
      mode = 'idle'
      if (raf) { cancelAnimationFrame(raf); raf = 0 }
      const h = sheet.offsetHeight || 400
      sheet.style.transition = 'transform .22s cubic-bezier(.2,.8,.3,1)'
      bg.style.transition = 'background-color .22s'
      if (dy > Math.min(120, h * 0.3) || (v > 0.5 && dy > 25)) {
        closing = true
        sheet.style.transform = 'translateY(100%)'
        bg.style.backgroundColor = 'rgba(0,0,0,0)'
        setTimeout(() => {
          // onClose може відмовити (незбережені зміни → «Скасувати») — тоді шторка повертається на місце
          Promise.resolve(closeRef.current()).then(r => { if (r === false) { closing = false; sheet.style.transform = ''; bg.style.backgroundColor = '' } })
        }, 200)
      } else {
        sheet.style.transform = ''
        bg.style.backgroundColor = ''
      }
    }
    // фон: не даємо прокручувати сторінку під шторкою
    const bgMove = (e: TouchEvent) => { if (!sheet.contains(e.target as Node)) e.preventDefault() }
    sheet.addEventListener('touchstart', start, { passive: true })
    sheet.addEventListener('touchmove', move, { passive: false })
    sheet.addEventListener('touchend', end)
    sheet.addEventListener('touchcancel', end)
    bg.addEventListener('touchmove', bgMove, { passive: false })
    return () => {
      sheet.removeEventListener('touchstart', start)
      sheet.removeEventListener('touchmove', move)
      sheet.removeEventListener('touchend', end)
      sheet.removeEventListener('touchcancel', end)
      bg.removeEventListener('touchmove', bgMove)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [open])

  if (!open) return null
  return (
    <div className="sheet-wrap" ref={wrap} onClick={() => { void onClose() }}>
      <div className="sheet" ref={ref} onClick={e => e.stopPropagation()} role="dialog">
        <div className="sheet-grab"><div className="sheet-handle" /></div>
        <div className="sheet-top">
          {title ? <div className="sheet-title">{title}</div> : <span />}
          <button className="icon-btn sm" onClick={() => { void onClose() }} aria-label="Закрити"><Icon name="x" size={20} color="var(--muted)" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Stepper({ value, min = 0, max = 99, onChange }: { value: number; min?: number; max?: number; onChange: (v: number) => void }) {
  return (
    <div className="stepper">
      <button onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Менше">−</button>
      <b>{value}</b>
      <button onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="Більше">+</button>
    </div>
  )
}

export function Screen({ title, onBack, children, right }: { title: string; onBack: () => void; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="screen-overlay">
      <div className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Назад"><Icon name="chev" size={24} /></button>
        <div className="topbar-title">{title}</div>
        <div className="topbar-right">{right}</div>
      </div>
      <div className="overlay-body">{children}</div>
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map(([v, l]) => (
        <button key={v} className={'seg-item' + (v === value ? ' on' : '')} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  )
}

export function Switch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return <button className={'switch' + (on ? ' on' : '')} onClick={() => onChange(!on)} role="switch" aria-checked={on}><span /></button>
}

export function Chips({ options, value, onChange, color = 'fire' }: { options: string[]; value: string | null; onChange: (v: string | null) => void; color?: string }) {
  return (
    <div className="chips">
      {options.map(o => (
        <button key={o} className={'chip' + (o === value ? ' on ' + color : '')} onClick={() => onChange(o === value ? null : o)}>{o}</button>
      ))}
    </div>
  )
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="label">{children}</div>
}

/** Показати тост з будь-якого місця (App підписується через toastBus) */
export const toastBus: { show: null | ((t: { text: string; undo?: () => void }) => void) } = { show: null }
export function showToast(text: string, undo?: () => void) { toastBus.show?.({ text, undo }) }

export function Toast({ text, action, onAction, onClose }: { text: string; action?: string; onAction?: () => void; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 8000)
    return () => clearTimeout(t)
  }, [onClose])
  return (
    <div className="toast" role="status" aria-live="polite">
      <span>{text}</span>
      {action && <button onClick={() => { onAction?.(); onClose() }}>{action}</button>}
    </div>
  )
}

/** Розбір 'хв:сек' або 'хв' у секунди */
export function parseDuration(s: string): number | null {
  s = s.trim().replace(',', '.')
  if (!s) return null
  const parts = s.split(':').map(Number)
  if (parts.some(isNaN)) return null
  if (parts.length === 1) return Math.round(parts[0] * 60)
  // секунди (і хвилини в г:хв:с) понад 59 — помилка введення, а не «7:75 = 8:15»
  if (parts.length === 2) return parts[1] > 59 ? null : parts[0] * 60 + parts[1]
  if (parts[1] > 59 || parts[2] > 59) return null
  return parts[0] * 3600 + parts[1] * 60 + parts[2]
}

/** Рядок «7:00» / «7» / «7.5» → поля [хв, с] */
function splitDuration(v: string): [string, string] {
  const t = v.trim()
  if (!t) return ['', '']
  if (t.includes(':')) {
    const p = t.split(':')
    if (p.length === 3) return [String(Number(p[0]) * 60 + Number(p[1])), p[2]] // г:хв:с → хвилини
    return [p[0], p[1] ?? '']
  }
  const sec = parseDuration(t)
  if (sec == null) return [t, '']
  return [String(Math.floor(sec / 60)), sec % 60 ? String(sec % 60).padStart(2, '0') : '']
}

/**
 * Тривалість двома полями «хв» і «с» з цифровою клавіатурою (на Android у цифровій клавіатурі немає «:»).
 * Працює з тим самим рядком, що й раніше: віддає «7:05», порожнє — «», некоректне (секунди > 59) — як є, «7:75»:
 * parseDuration його не приймає, тож форма показує помилку, а не вважає поле порожнім.
 */
export function DurationInput({ value, onChange, size = 'md', autoFocus, label = 'Тривалість' }: {
  value: string; onChange: (v: string) => void; size?: 'big' | 'md' | 'sm'; autoFocus?: boolean; label?: string
}) {
  const [[m, sec], setParts] = useState<[string, string]>(() => splitDuration(value))
  const last = useRef(value)
  useEffect(() => { if (value !== last.current) { last.current = value; setParts(splitDuration(value)) } }, [value])
  const bad = sec !== '' && Number(sec) > 59
  const emit = (nm: string, ns: string) => {
    setParts([nm, ns])
    const out = !nm && !ns ? '' : `${nm || '0'}:${(ns || '0').padStart(2, '0')}`
    last.current = out
    onChange(out)
  }
  const digits = (x: string) => x.replace(/[^0-9]/g, '').slice(0, 3)
  return (
    <div className={'dur dur-' + size}>
      <div className="dur-row">
        <input className={'input dur-in' + (size === 'big' ? ' big' : '')} inputMode="numeric" pattern="[0-9]*" placeholder="0" value={m} autoFocus={autoFocus}
          aria-label={`${label}: хвилини`} onChange={e => emit(digits(e.target.value), sec)} />
        <span className="dur-u">хв</span>
        <input className={'input dur-in' + (size === 'big' ? ' big' : '') + (bad ? ' invalid' : '')} inputMode="numeric" pattern="[0-9]*" placeholder="00" value={sec}
          aria-label={`${label}: секунди`} aria-invalid={bad} onChange={e => emit(m, digits(e.target.value).slice(0, 2))} />
        <span className="dur-u">с</span>
      </div>
      {bad && <div className="field-error" role="alert">Секунди — від 0 до 59</div>}
    </div>
  )
}
