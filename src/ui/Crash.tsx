import { Component, type ReactNode } from 'react'
import { get } from 'idb-keyval'
import { KEY } from '../lib/store'

// Якщо екран падає під час показу, React лишає білу сторінку без виходу. Цей запасний екран
// дає перезапустити застосунок і зберегти копію даних просто зі сховища — щоб нічого не загубити.
async function saveRaw() {
  let data: unknown = null
  try { const b = localStorage.getItem(KEY); if (b) data = JSON.parse(b) } catch { /* empty */ }
  if (!data) { try { data = await get(KEY) } catch { /* empty */ } }
  if (!data) { alert('Не вдалося прочитати дані зі сховища.'); return }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  a.download = `routine-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
}

export class Crash extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() { return { error: true } }
  componentDidCatch(e: unknown) { console.error(e) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="page onboarding" role="alert">
        <h1 className="center">Щось пішло не так</h1>
        <p className="muted center">Екран не вдалося показати. Твої дані на місці — спершу збережи копію, потім перезапусти.</p>
        <button className="btn ghost" onClick={() => void saveRaw()}>Зберегти резервну копію</button>
        <button className="btn primary" onClick={() => location.reload()}>Перезапустити</button>
      </div>
    )
  }
}
