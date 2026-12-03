import { useCallback, useEffect, useRef, useState } from 'react'
import { StoreProvider, parseBackup, presetHabits, useStore } from './lib/store'
import { Icon, Toast, toastBus } from './ui/kit'
import { applyTheme } from './ui/theme'
import { ConfirmHost, inform, leaveGuard, shieldTaps } from './ui/confirm'
import { Today } from './screens/Today'
import { ValueSheet } from './screens/ValueSheet'
import { Timer } from './screens/Timer'
import { AbstainDaySheet, AbstainDetail, AbstainEdit, AbstainScreen, RelapseSheet } from './screens/Abstain'
import { Stats } from './screens/Stats'
import { HabitCal } from './screens/HabitCal'
import { DayEdit } from './screens/DayEdit'
import { HabitEdit, PauseSheet, SettingsScreen } from './screens/Settings'
import { AchievementsScreen, Celebration } from './screens/Achievements'
import { earnedNow, type Achievement } from './lib/achievements'

export type Overlay =
  | { type: 'value'; habitId: string; key: string }
  | { type: 'timer'; habitId: string; key: string }
  | { type: 'day'; key: string }
  | { type: 'settings' }
  | { type: 'habit'; habitId: string | null }
  | { type: 'abstainEdit'; id: string | null; preset?: string }
  | { type: 'relapse'; id: string; past?: boolean; at?: number }
  | { type: 'abstainDay'; id: string; day: number } // day — північ обраного дня (ms)
  | { type: 'pause' }
  | { type: 'abstain'; id: string }
  | { type: 'habitCal'; habitId: string }

type Tab = 'today' | 'abstain' | 'ach' | 'stats'

function Shell() {
  const { loaded, loadError, saveError, retryLoad, retrySave, state, today, now, update, replaceState } = useStore()
  const restoreRef = useRef<HTMLInputElement>(null)
  useEffect(() => { applyTheme(state.settings.theme, new Date(now), state.settings.place) }, [now, state.settings.theme, state.settings.place])
  const [tab, setTab] = useState<Tab>('today')
  const [stack, setStack] = useState<Overlay[]>([])
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null)
  const open = useCallback((o: Overlay) => setStack(s => [...s, o]), [])
  const close = useCallback(() => setStack(s => s.slice(0, -1)), [])
  const closeToast = useCallback(() => setToast(null), [])
  useEffect(() => { toastBus.show = setToast; return () => { toastBus.show = null } }, [])
  // кнопка «Назад» на Android закриває верхній екран/шторку, а не застосунок
  // history.back() асинхронний: якщо додати запис, поки він не завершився (подвійний тап — закрив шторку
  // й одразу відкрив сторінку), «назад» зʼїдає новий запис, і наступне «Назад» закриває застосунок.
  // Тому поки наш «назад» не дійшов (popstate), нові записи не додаємо — дописуємо їх після.
  const depth = useRef(0) // скільки записів історії зараз наші
  const want = useRef(0) // скільки має бути (= кількість відкритих екранів)
  const backPending = useRef(false)
  want.current = stack.length
  const sync = useCallback(() => {
    if (backPending.current) return
    while (depth.current < want.current) { history.pushState({ overlay: depth.current + 1 }, ''); depth.current++ }
    if (depth.current > want.current) { backPending.current = true; history.go(want.current - depth.current); depth.current = want.current }
  }, [])
  useEffect(sync, [stack.length, sync])
  const prevLen = useRef(0)
  useEffect(() => { if (stack.length < prevLen.current) shieldTaps(); prevLen.current = stack.length }, [stack.length])
  useEffect(() => {
    const onPop = () => {
      if (backPending.current) { backPending.current = false; sync(); return }
      if (depth.current <= 0) return
      const guard = leaveGuard.fn
      if (guard) {
        // незбережені зміни: повертаємо запис історії й питаємо; закриваємо лише якщо дозволили
        history.pushState({ overlay: depth.current }, '')
        guard().then(ok => { if (ok) setStack(s => s.slice(0, -1)) })
        return
      }
      depth.current--; setStack(s => s.slice(0, -1))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [sync])

  const [celebrate, setCelebrate] = useState<{ a: Achievement; more: number } | null>(null)

  // нові досягнення: зберігаємо назавжди й вітаємо
  useEffect(() => {
    if (!loaded || !state.onboarded) return
    const known = state.achievements ?? {}
    const earned = earnedNow(state, today, Math.max(now, Date.now())) // не чекаємо 30-секундного тіку після зриву
    const ids = new Set(earned.map(x => x.id))
    const fresh = earned.filter(x => !known[x.id])
    const lost = Object.keys(known).filter(id => !ids.has(id)) // серія обнулилась — медалі зникають
    if (!fresh.length && !lost.length) return
    const t = Date.now()
    update(s => { s.achievements ??= {}; lost.forEach(id => { delete s.achievements![id] }); fresh.forEach(f => { s.achievements![f.id] = t }) })
    if (!fresh.length) return
    // не вітаємо вдруге ту саму медаль протягом 20 год (зняв і знову поставив галочку)
    let seen: Record<string, number> = {}
    try { seen = JSON.parse(localStorage.getItem('ach-celebrated') || '{}') } catch { /* empty */ }
    const worth = fresh.filter(f => !seen[f.id] || t - seen[f.id] > 20 * 3600000)
    fresh.forEach(f => { seen[f.id] = seen[f.id] && t - seen[f.id] <= 20 * 3600000 ? seen[f.id] : t })
    for (const k of Object.keys(seen)) if (t - seen[k] > 3 * 86400000) delete seen[k]
    try { localStorage.setItem('ach-celebrated', JSON.stringify(seen)) } catch { /* empty */ }
    if (!worth.length) return
    const weight = (x: Achievement) => (x.unit === 'weeks' ? x.n * 7 : x.n) + (x.scope === 'global' ? 0.5 : 0)
    const top = [...worth].sort((a, b) => weight(b) - weight(a))[0]
    if (top.n >= 3 || top.scope === 'global') {
      setCelebrate({ a: top, more: worth.length - 1 })
      navigator.vibrate?.([80, 60, 80, 60, 220])
    }
  }, [state, today, now, loaded, update])

  if (loadError) return (
    <div className="page onboarding" role="alert">
      <div className="empty-icon"><Icon name="flame" size={64} color="var(--border)" /></div>
      <h1 className="center">Не вдалося відкрити твої дані</h1>
      <p className="muted center">Телефон не дав прочитати сховище застосунку. Дані не видалено — нічого не змінюю, доки вони не відкриються.</p>
      <button className="btn primary" onClick={retryLoad}>Спробувати ще</button>
      <p className="muted small center">Не допомагає — закрий застосунок повністю і відкрий знову. Якщо звільниш місце на телефоні, теж може допомогти.</p>
    </div>
  )
  if (!loaded) return <div className="splash"><Icon name="flame" size={48} color="var(--fire)" /></div>

  if (!state.onboarded && state.habits.length === 0) {
    return (
      <div className="page onboarding">
        <div className="empty-icon"><Icon name="flame" size={72} color="var(--fire)" /></div>
        <h1 className="center">Трекер рутини</h1>
        <p className="muted center">Стріки з пощадою, таймер для практик, лічильники звичок, які кидаєш, і статистика. Усе зберігається на цьому телефоні й працює без інтернету.</p>
        <button className="btn primary" onClick={() => update(s => { s.onboarded = true })}>Почати з нуля</button>
        <button className="btn ghost" onClick={() => update(s => { s.habits = presetHabits(today); s.onboarded = true })}>Спробувати приклад (4 справи)</button>
        <p className="muted small center">Справи потім можна змінити в налаштуваннях.</p>
        <button className="link small center-self" onClick={() => restoreRef.current?.click()}><Icon name="undo" size={14} /> Відновити з резервної копії</button>
        <input ref={restoreRef} type="file" accept="application/json,.json" hidden onChange={async e => {
          const f = e.target.files?.[0]; if (!f) return
          try { replaceState(await parseBackup(f)) } catch { void inform('Не вдалося прочитати файл. Обери файл резервної копії, який зберіг застосунок, — його назва починається з «routine-backup-» і закінчується на «.json».') }
        }} />
      </div>
    )
  }

  const top = stack[stack.length - 1]

  return (
    <div className="app">
      <div className="doodle" aria-hidden="true" />
      <ConfirmHost />
      {saveError && (
        <div className="save-error" role="alert">
          <span><b>Зміни не збережено.</b> Можливо, на телефоні закінчилось місце.</span>
          <button onClick={retrySave}>Спробувати ще</button>
        </div>
      )}
      <main className="main">
        {tab === 'today' && <Today onOpen={open} />}
        {tab === 'abstain' && <AbstainScreen onOpen={open} />}
        {tab === 'ach' && <AchievementsScreen />}
        {tab === 'stats' && <Stats onOpen={open} />}
      </main>
      <nav className="tabbar">
        {([['today', 'Рутина', 'today'], ['abstain', 'Звички', 'ban'], ['ach', 'Досягнення', 'trophy'], ['stats', 'Статистика', 'stats']] as const).map(([k, l, ic]) => (
          <button key={k} className={'tab' + (tab === k ? ' on' : '')} onClick={() => { setTab(k); setStack([]) }}>
            <Icon name={ic} size={22} color={tab === k ? 'var(--fire)' : 'var(--muted)'} />
            <span>{l}</span>
          </button>
        ))}
      </nav>

      {/* повноекранні екрани — стопкою, «назад» повертає на попередній */}
      {stack.map((o, i) => {
        const style = { position: 'relative' as const, zIndex: 20 + i }
        switch (o.type) {
          case 'settings': return <div key={i} style={style}><SettingsScreen onClose={close} onOpen={open} /></div>
          case 'habit': return <div key={i} style={style}><HabitEdit habitId={o.habitId} onClose={close} /></div>
          case 'abstain': return <div key={i} style={style}><AbstainDetail id={o.id} onClose={close} onOpen={open} /></div>
          case 'habitCal': return <div key={i} style={style}><HabitCal habitId={o.habitId} onClose={close} onOpen={open} /></div>
          case 'day': return <div key={i} style={style}><DayEdit dateKey={o.key} onClose={close} /></div>
          case 'timer': return <div key={i} style={style}><Timer habitId={o.habitId} dateKey={o.key} onClose={() => setStack(s => s.filter(x => x !== o && x.type !== 'value'))} onManual={() => setStack(s => s.map(x => (x === o ? { type: 'value', habitId: o.habitId, key: o.key } : x)))} /></div>
          default: return null
        }
      })}
      {top?.type === 'value' && <ValueSheet habitId={top.habitId} dateKey={top.key} onClose={close} onOpen={o => setStack(s => {
        const prev = s[s.length - 2]
        if (o.type === 'habitCal' && prev?.type === 'habitCal' && prev.habitId === o.habitId) return s.slice(0, -1) // уже з календаря
        return o.type === 'timer' || o.type === 'habitCal' ? [...s.slice(0, -1), o] : [...s, o]
      })} />}
      {top?.type === 'abstainDay' && <AbstainDaySheet id={top.id} day={top.day} onClose={close} onOpen={open} />}
      {top?.type === 'relapse' && <RelapseSheet id={top.id} past={top.past} presetAt={top.at} onClose={close} onToast={(text, undo) => setToast({ text, undo })} />}
      {top?.type === 'abstainEdit' && <AbstainEdit id={top.id} preset={top.preset} onClose={close} />}
      {top?.type === 'pause' && <PauseSheet onClose={close} />}
      {celebrate && <Celebration a={celebrate.a} more={celebrate.more} onClose={() => setCelebrate(null)} />}
      {toast && <Toast text={toast.text} action={toast.undo ? 'Скасувати' : undefined} onAction={toast.undo} onClose={closeToast} />}
    </div>
  )
}

export default function App() {
  return <StoreProvider><Shell /></StoreProvider>
}
