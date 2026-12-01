import { useEffect, useState } from 'react'

// Власні вікна замість системних confirm()/alert() («Повідомлення з nunamniroi.github.io»)
interface Btn { label: string; value: string; kind: 'ghost' | 'primary' | 'danger-fill' }
interface Req { text: string; btns: Btn[]; resolve: (v: string | null) => void }
let push: ((r: Req) => void) | null = null

function open(text: string, btns: Btn[]): Promise<string | null> {
  return new Promise(resolve => {
    if (!push) { resolve(window.confirm(text) ? btns[btns.length - 1].value : null); return }
    push({ text, btns, resolve })
  })
}

export function ask(text: string, opts: { ok?: string; danger?: boolean } = {}): Promise<boolean> {
  return open(text, [{ label: 'Скасувати', value: 'no', kind: 'ghost' }, { label: opts.ok ?? 'Так', value: 'yes', kind: (opts.danger ?? true) ? 'danger-fill' : 'primary' }]).then(v => v === 'yes')
}

/** Повідомлення з однією кнопкою (замість alert) */
export function inform(text: string): Promise<void> {
  return open(text, [{ label: 'Зрозуміло', value: 'ok', kind: 'primary' }]).then(() => undefined)
}

/** Незбережені зміни: 'save' | 'discard' | null (лишитися) */
export function askLeave(): Promise<'save' | 'discard' | null> {
  return open('Зберегти зміни?', [{ label: 'Не зберігати', value: 'discard', kind: 'ghost' }, { label: 'Зберегти', value: 'save', kind: 'primary' }]) as Promise<'save' | 'discard' | null>
}

/** Захист від втрати змін для кнопки «Назад» Android: форма реєструє функцію, App питає її перед закриттям */
export const leaveGuard: { fn: null | (() => Promise<boolean>) } = { fn: null }

export function ConfirmHost() {
  const [q, setQ] = useState<Req | null>(null)
  useEffect(() => { push = setQ; return () => { push = null } }, [])
  if (!q) return null
  const done = (v: string | null) => { q.resolve(v); setQ(null) }
  return (
    <div className="confirm-wrap" onClick={() => done(null)}>
      <div className="confirm" role="alertdialog" onClick={e => e.stopPropagation()}>
        <p>{q.text}</p>
        <div className="confirm-btns">
          {q.btns.map(b => <button key={b.value} className={'btn ' + b.kind} onClick={() => done(b.value)}>{b.label}</button>)}
        </div>
      </div>
    </div>
  )
}
