import { useEffect, useState } from 'react'

// Власне вікно підтвердження замість системного confirm() («Повідомлення з nunamniroi.github.io»)
interface Req { text: string; ok: string; danger: boolean; resolve: (v: boolean) => void }
let push: ((r: Req) => void) | null = null

export function ask(text: string, opts: { ok?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise(resolve => {
    if (!push) { resolve(window.confirm(text)); return }
    push({ text, ok: opts.ok ?? 'Так', danger: opts.danger ?? true, resolve })
  })
}

export function ConfirmHost() {
  const [q, setQ] = useState<Req | null>(null)
  useEffect(() => { push = setQ; return () => { push = null } }, [])
  if (!q) return null
  const done = (v: boolean) => { q.resolve(v); setQ(null) }
  return (
    <div className="confirm-wrap" onClick={() => done(false)}>
      <div className="confirm" role="alertdialog" onClick={e => e.stopPropagation()}>
        <p>{q.text}</p>
        <div className="confirm-btns">
          <button className="btn ghost" onClick={() => done(false)}>Скасувати</button>
          <button className={'btn ' + (q.danger ? 'danger-fill' : 'primary')} onClick={() => done(true)}>{q.ok}</button>
        </div>
      </div>
    </div>
  )
}
