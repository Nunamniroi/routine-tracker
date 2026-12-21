import { DEMO, makeDemoState } from '../lib/demo'
import { useEffect, useRef, useState } from 'react'
import { useStore, uid, emptyState, parseBackup } from '../lib/store'
import { activeHabits, isMandatory, rulesOf, setMandatory } from '../lib/streaks'
import { addDays, cmpKey, humanDate, diffDays, plural, DAYS } from '../lib/date'
import type { Habit, HabitBreak, HabitKind, Routine, State, TimerMode } from '../lib/types'
import { Chips, DurationInput, Icon, Label, Screen, Segmented, Sheet, Stepper, Switch, parseDuration, showToast } from '../ui/kit'
import { ask, askLeave, inform, leaveGuard } from '../ui/confirm'
import { fmtDuration } from '../lib/date'
import type { Overlay } from '../App'
import { THEME_NAMES, themeBounds } from '../ui/theme'
import { resetAchievements } from '../lib/achievements'
import { KYIV } from '../ui/sun'

function download(name: string, data: string, type: string) {
  const blob = new Blob([data], { type })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

function toCSV(s: State): string {
  const esc = (v: unknown) => { const t = String(v ?? ''); return /[",\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
  const rows: string[][] = [['date', 'type', 'name', 'routine', 'done', 'value', 'unit', 'mood', 'note']]
  const keys = Object.keys(s.days).sort()
  for (const k of keys) {
    const d = s.days[k]
    for (const [id, e] of Object.entries(d.entries)) {
      const h = s.habits.find(x => x.id === id)
      if (!h) continue
      const val = e.value == null ? '' : h.kind === 'time' ? (e.value / 60).toFixed(2) : String(e.value)
      rows.push([k, 'habit', h.name, h.routine, e.done ? '1' : '0', val, h.kind === 'time' ? 'хв' : h.unit ?? '', '', e.note ?? ''])
    }
    if (d.mood || d.note) rows.push([k, 'mood', '', '', '', '', '', String(d.mood ?? ''), d.note ?? ''])
  }
  for (const a of s.abstains) {
    rows.push([new Date(a.startAt).toISOString(), 'abstain_start', a.name, '', '', '', '', '', ''])
    for (const r of a.relapses) rows.push([new Date(r.at).toISOString(), 'relapse', a.name, '', '', '', '', '', [r.trigger, r.note].filter(Boolean).join(' — ')])
  }
  for (const p of s.pauses) rows.push([p.from, 'pause', p.reason, '', '', '', '', '', `до ${p.to}`])
  return '﻿' + rows.map(r => r.map(esc).join(',')).join('\n')
}

export function SettingsScreen({ onClose, onOpen }: { onClose: () => void; onOpen: (o: Overlay) => void }) {
  const { state, today, update, replaceState } = useStore()
  const file = useRef<HTMLInputElement>(null)
  const st = state.settings
  const set = (fn: (s: State['settings']) => void) => update(s => fn(s.settings))
  const activePause = state.pauses.filter(p => cmpKey(p.to, today) >= 0)
  const archived = state.habits.filter(h => h.archived).sort((a, b) => a.name.localeCompare(b.name, 'uk'))

  const restore = async (f: File) => {
    try {
      const data = await parseBackup(f)
      if (await ask('Замінити всі поточні дані даними з копії?')) replaceState(data)
    } catch { void inform('Не вдалося прочитати файл. Обери файл резервної копії, який зберіг застосунок, — його назва починається з «routine-backup-» і закінчується на «.json».') }
  }

  return (
    <Screen title="Налаштування" onBack={onClose}>
      {DEMO && <div className="card demo-note">
        <div><b>Це демо-версія</b></div>
        <div className="muted small">Вигадані дані для показу. Твій справжній застосунок і його дані окремо, їх тут не видно. Щодня демо оновлюється саме.</div>
        <button className="btn ghost" onClick={async () => { if (await ask('Повернути демо до початкового вигляду? Усі зміни в демо зникнуть.')) { replaceState(makeDemoState(Date.now())); showToast('Демо скинуто') } }}>Скинути демо</button>
      </div>}

      <div className="group-title">СПРАВИ</div>
      <div className="card list">
        {activeHabits(state).map((h, i, arr) => (
          <div className="list-row" key={h.id}>
            <Icon name={h.routine === 'morning' ? 'sun' : 'moon'} size={18} color={h.routine === 'morning' ? 'var(--morning)' : 'var(--evening)'} />
            <button className="list-main" onClick={() => onOpen({ type: 'habit', habitId: h.id })}>{h.name}</button>
            <button className="icon-btn sm" disabled={i === 0} onClick={() => update(s => { const a = s.habits.find(x => x.id === h.id)!, b = s.habits.find(x => x.id === arr[i - 1].id)!; [a.order, b.order] = [b.order, a.order] })}><Icon name="chevu" size={18} /></button>
            <button className="icon-btn sm" disabled={i === arr.length - 1} onClick={() => update(s => { const a = s.habits.find(x => x.id === h.id)!, b = s.habits.find(x => x.id === arr[i + 1].id)!; [a.order, b.order] = [b.order, a.order] })}><Icon name="chevd" size={18} /></button>
          </div>
        ))}
        <button className="list-row add" onClick={() => onOpen({ type: 'habit', habitId: null })}><Icon name="plus" size={18} /> Додати справу</button>
      </div>

      {archived.length > 0 && <>
        <div className="group-title">АРХІВ</div>
        <div className="card list">
          {archived.map(h => (
            <div className="list-row" key={h.id}>
              <Icon name={h.routine === 'morning' ? 'sun' : 'moon'} size={18} color="var(--muted)" />
              <div className="list-main muted">{h.name}</div>
              <button className="btn-outline accent" onClick={() => {
                update(s => {
                  const x = s.habits.find(y => y.id === h.id)!
                  x.archived = false
                  // закриваємо перерву архіву: вона тривала до вчора (повернули й архівували в один день — перерви не було)
                  const open = x.breaks?.find(b => !b.to)
                  if (open) { const to = addDays(today, -1); if (cmpKey(to, open.from) < 0) x.breaks = x.breaks!.filter(b => b !== open); else open.to = to }
                })
                showToast(`«${h.name}» повернено в ${h.routine === 'morning' ? 'ранок' : 'вечір'}`)
              }}>Повернути</button>
            </div>
          ))}
          <div className="list-note muted small">Історія й рекорди збережені — справа повернеться разом з ними.</div>
        </div>
      </>}

      <div className="group-title">НАГАДУВАННЯ</div>
      <div className="card list">
        <div className="list-row"><Icon name="bell" size={18} color="var(--morning)" /><div className="list-main"><div>Ранок</div><div className="muted small">з цього часу, якщо ще нічого не відмічено</div></div>
          <input className="input time" type="time" value={st.remindMorning.time} onChange={e => set(x => { x.remindMorning.time = e.target.value })} />
          <Switch on={st.remindMorning.on} onChange={v => set(x => { x.remindMorning.on = v })} /></div>
        <div className="list-row"><Icon name="bell" size={18} color="var(--evening)" /><div className="list-main"><div>Вечір</div><div className="muted small">з цього часу, якщо день ще не зараховано</div></div>
          <input className="input time" type="time" value={st.remindEvening.time} onChange={e => set(x => { x.remindEvening.time = e.target.value })} />
          <Switch on={st.remindEvening.on} onChange={v => set(x => { x.remindEvening.on = v })} /></div>
        <div className="note small">Нагадування показується банером угорі екрана «Рутина».</div>
      </div>

      <div className="group-title">ПРАВИЛА ПОВНОГО ДНЯ</div>
      <div className="card list">
        {(() => {
          const r = rulesOf(state)
          const hs = activeHabits(state)
          const setR = (patch: Partial<typeof r>) => update(x => { x.settings.rules = { ...rulesOf(x), ...patch } })
          const part = (rt: 'morning' | 'evening') => {
            const isM = rt === 'morning'
            const all = hs.filter(h => h.routine === rt && h.schedule.type !== 'perWeek')
            const pr = all.filter(h => isMandatory(state, h, today))
            const min = Math.min(isM ? r.morningMin : r.eveningMin, all.length)
            const names = pr.map(h => h.name)
            const any = (n: number) => `${n} ${plural(n, ['будь-яка', 'будь-які', 'будь-яких'])}`
            const join = (l: string[]) => l.length > 1 ? `${l.slice(0, -1).join(', ')} і ${l[l.length - 1]}` : l[0]
            const summary = min === 0 ? 'Рутина не обовʼязкова для вогника'
              : !pr.length ? any(min)
              : min >= pr.length ? `${join(names)}${min > pr.length ? ` + ще ${any(min - pr.length)}` : ''}`
              : min === 1 ? `одна з: ${names.join(' чи ')}` : `${min} з: ${names.join(', ')}`
            return (
              <div key={rt} className="rule-block">
                <div className="list-row">
                  <Icon name={isM ? 'sun' : 'moon'} size={18} color={isM ? 'var(--morning)' : 'var(--evening)'} />
                  <div className="list-main"><div>{isM ? 'Ранок' : 'Вечір'} — мінімум справ</div><div className="muted small">усього {all.length}</div></div>
                  <Stepper value={min} min={0} max={all.length} onChange={v => setR(isM ? { morningMin: v } : { eveningMin: v })} />
                </div>
                <div className="rule-prio">
                  <div className="muted small">Пріоритетні йдуть у мінімум першими — тапни, щоб обрати</div>
                  <div className="rule-chips">
                    {all.map(h => {
                      const on = pr.some(x => x.id === h.id)
                      return <button key={h.id} className={'rule-chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => update(x => setMandatory(x, h.id, !on, today))}>{h.name}</button>
                    })}
                  </div>
                  <div className="rule-sum"><span className="muted">Для вогника:</span> {summary}</div>
                </div>
              </div>
            )
          }
          return <>
            {part('morning')}
            {part('evening')}
            <div className="list-row"><Icon name="heart" size={18} color="var(--grace)" /><div className="list-main"><div>Пощада</div><div className="muted small">1 неповний день не ламає стрік, 2 поспіль — ламають</div></div>
              <Switch on={r.grace} onChange={v => setR({ grace: v })} /></div>
            
          </>
        })()}
      </div>

      <div className="group-title">ВИГЛЯД</div>
      <div className="card">
        <Chips options={THEME_NAMES.map(x => x[1])} value={(THEME_NAMES.find(x => x[0] === (st.theme ?? 'auto')) ?? THEME_NAMES[0])[1]}
          onChange={(v: string | null) => { const m = THEME_NAMES.find(x => x[1] === v)?.[0] ?? 'auto'; set(x => { x.theme = m as NonNullable<typeof x.theme> }) }} />
        {(() => {
          const b = themeBounds(new Date(), st.place ?? KYIV)
          const t = (x: number | Date) => new Date(x).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })
          return <div className="muted small">
            Сьогодні: схід {t(b.sunrise)}, захід {t(b.sunset)}.<br />
            Авто: ранок {t(b.morningFrom)} · день {t(b.dayFrom)} · обід {t(b.noonFrom)} · вечір {t(b.eveningFrom)} · ніч {t(b.nightFrom)}
          </div>
        })()}
        <div className="row-between small">
          <span className="muted">Місце: {(st.place ?? KYIV).name}</span>
          <button className="link small" onClick={() => {
            if (!navigator.geolocation) { void inform('Телефон не дає визначити місце. Лишаю Київ — схід і захід сонця рахуються для нього.'); return }
            navigator.geolocation.getCurrentPosition(
              pos => set(x => { x.place = { lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100, name: 'моє місце (GPS)' } }),
              () => void inform('Не вдалося визначити місце. Перевір, чи дозволено застосунку доступ до геолокації в налаштуваннях телефону, і спробуй ще. Поки лишаю Київ.'),
              { timeout: 15000, maximumAge: 7 * 86400000 })
          }}>Визначити за GPS</button>
        </div>
      </div>

      <div className="group-title">ДЕНЬ І СТРІКИ</div>
      <div className="card list">
        <div className="list-row"><Icon name="moon" size={18} color="var(--muted)" /><div className="list-main"><div>Новий день починається</div><div className="muted small">справи до цього часу — у вчора</div></div>
          <select className="input time" value={st.dayStartHour} onChange={e => set(x => { x.dayStartHour = Number(e.target.value) })}>
            {[0, 1, 2, 3, 4, 5, 6].map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
          </select></div>
        <button className="list-row" onClick={() => onOpen({ type: 'pause' })}><Icon name="snow" size={18} color="var(--pause)" /><div className="list-main"><div>Пауза</div><div className="muted small">{activePause.length ? `активна: ${humanDate(activePause[0].from, false)} – ${humanDate(activePause[0].to, false)}` : 'хвороба, травма, поїздка'}</div></div><Icon name="chevr" size={18} color="var(--muted)" /></button>
      </div>

      <div className="group-title">ДАНІ</div>
      <div className="card list">
        <div className="list-row"><Icon name="wifi" size={18} color="var(--done)" /><div className="list-main"><div>Працює офлайн</div><div className="muted small">усе зберігається на цьому телефоні</div></div></div>
        <button className="list-row" onClick={() => download(`routine-${today}.csv`, toCSV(state), 'text/csv;charset=utf-8')}><Icon name="dl" size={18} color="var(--muted)" /><div className="list-main"><div>Експорт у CSV</div><div className="muted small">для Excel / Google Sheets</div></div></button>
        <button className="list-row" onClick={() => download(`routine-backup-${today}.json`, JSON.stringify(state), 'application/json')}><Icon name="up" size={18} color="var(--muted)" /><div className="list-main"><div>Зберегти резервну копію</div><div className="muted small">файл .json — зберігай у хмарі</div></div></button>
        <button className="list-row" onClick={() => file.current?.click()}><Icon name="undo" size={18} color="var(--muted)" /><div className="list-main"><div>Відновити з копії</div><div className="muted small">замінить поточні дані</div></div></button>
        <button className="list-row" onClick={async () => { if (await ask('Скинути ВСІ досягнення? Відлік почнеться з нуля. Відмітки, стріки й історія зривів не зміняться.')) update(s => resetAchievements(s, 'all')) }}><Icon name="trophy" size={18} color="var(--reset)" /><div className="list-main"><div style={{ color: 'var(--reset-t)' }}>Скинути всі досягнення</div><div className="muted small">історія відміток лишається</div></div></button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => e.target.files?.[0] && restore(e.target.files[0])} />
      </div>
      <div className="muted small center pad">Трекер рутини · v1</div>
    </Screen>
  )
}

export function PauseSheet({ onClose }: { onClose: () => void }) {
  const { state, today, addPause, update } = useStore()
  const [reason, setReason] = useState<string | null>('Хвороба')
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(addDays(today, 3))
  const n = diffDays(to, from) + 1
  // QA №7: пояснюємо, чому не можна, замість «на -333 дні» / «на NaN днів»
  const dateErr = !from || !to || isNaN(n) ? 'Обери обидві дати' : n < 1 ? 'Дата «По» не може бути раніше за «З»' : n > 60 ? `Пауза — не довше 60 днів, зараз ${n}` : ''
  const valid = !dateErr
  const list = [...state.pauses].sort((a, b) => cmpKey(b.from, a.from)).slice(0, 5)
  return (
    <Sheet open onClose={onClose} title={<><Icon name="snow" size={22} color="var(--pause)" /> Пауза</>}>
      <p className="muted">Пропуски в ці дні не рахуються, а повністю виконаний день іде в стрік, як звичайний. У календарі — блакитні. Звички паузу не отримують — лише рутина.</p>
      <Label>Причина</Label>
      <Chips options={['Хвороба', 'Травма', 'Поїздка', 'Інше']} value={reason} onChange={setReason} color="pause" />
      <div className="row gap">
        <div className="grow"><Label>З</Label><input className="input" type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div className="grow"><Label>По</Label><input className="input" type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
      </div>
      {dateErr && <div className="field-error" role="alert">{dateErr}</div>}
      <button className="btn pause-fill" disabled={!valid} onClick={() => { addPause({ from, to, reason: reason ?? 'Інше' }); onClose() }}>
        {valid ? <>Поставити паузу на {n} {plural(n, DAYS)}</> : 'Поставити паузу'}
      </button>
      {list.length > 0 && <>
        <Label>Паузи</Label>
        {list.map(p => (
          <div className="list-row" key={p.id}>
            <span className="list-main">{p.reason}: {humanDate(p.from, false)} – {humanDate(p.to, false)}</span>
            {cmpKey(p.from, today) <= 0 && cmpKey(p.to, today) >= 0
              ? <button className="link small" onClick={() => update(s => { const x = s.pauses.find(y => y.id === p.id)!; if (cmpKey(x.from, today) >= 0) s.pauses = s.pauses.filter(y => y.id !== p.id); else x.to = addDays(today, -1) })}>Завершити</button>
              : <button className="icon-btn sm" aria-label="Видалити паузу" onClick={async () => { if (await ask(`Видалити паузу «${p.reason}»? Ці дні знову рахуватимуться.`)) update(s => { s.pauses = s.pauses.filter(y => y.id !== p.id) }) }}><Icon name="trash" size={18} color="var(--muted)" /></button>}
          </div>
        ))}
      </>}
    </Sheet>
  )
}

/** Перерви однієї справи: дні не рахуються ні в плюс, ні в мінус (як пауза, але лише для цієї справи) */
function Breaks({ h, onChange }: { h: Habit; onChange: (b: HabitBreak[]) => void }) {
  const { today } = useStore()
  const list = [...(h.breaks ?? [])].sort((a, b) => cmpKey(b.from, a.from))
  const [form, setForm] = useState<{ from: string; to: string } | null>(null)
  const n = form ? diffDays(form.to, form.from) + 1 : 0
  const err = !form ? '' : !form.from || !form.to || isNaN(n) ? 'Обери обидві дати' : n < 1 ? 'Дата «По» не може бути раніше за «З»' : ''
  return <>
    <Sec title="Перерви" />
    <div className="hf-hint">Дні перерви не рахуються ні в плюс, ні в мінус: стрік і % не страждають. Як пауза, але лише для цієї справи. Поки справа в архіві, перерва записується сама.</div>
    {list.map(b => (
      <div className="hf-row" key={b.from + (b.to ?? '')}>
        <div className="list-main">{humanDate(b.from, false)} – {b.to ? humanDate(b.to, false) : 'досі'}</div>
        <button className="icon-btn sm" aria-label="Видалити перерву" onClick={() => onChange((h.breaks ?? []).filter(x => x !== b))}><Icon name="trash" size={18} color="var(--muted)" /></button>
      </div>
    ))}
    {form ? <>
      <div className="row gap hf-break-dates">
        <div className="grow"><Label>З</Label><input className="input hf-field" type="date" value={form.from} onChange={e => setForm({ ...form, from: e.target.value })} /></div>
        <div className="grow"><Label>По</Label><input className="input hf-field" type="date" value={form.to} onChange={e => setForm({ ...form, to: e.target.value })} /></div>
      </div>
      {err && <div className="field-error" role="alert">{err}</div>}
      <div className="row gap">
        <button className="btn ghost grow" onClick={() => setForm(null)}>Скасувати</button>
        <button className="btn primary grow" disabled={!!err} onClick={() => { onChange([...(h.breaks ?? []), { from: form.from, to: form.to }]); setForm(null) }}>
          {err ? 'Додати' : <>Додати {n} {plural(n, DAYS)}</>}
        </button>
      </div>
    </> : <button className="link small hf-link" onClick={() => setForm({ from: addDays(today, -7), to: addDays(today, -1) })}>+ Додати перерву</button>}
  </>
}

function Sec({ title }: { title: string }) {
  return <div className="hf-sec"><span>{title}</span><i /></div>
}

export function HabitEdit({ habitId, onClose }: { habitId: string | null; onClose: () => void }) {
  const { state, today, upsertHabit, update } = useStore()
  const ex = habitId ? state.habits.find(h => h.id === habitId) : undefined
  const [h, setH] = useState<Habit>(() => ex ? JSON.parse(JSON.stringify(ex)) : {
    id: uid(), name: '', routine: 'morning', kind: 'check', schedule: { type: 'daily' }, createdAt: today, order: 0, timerMode: 'both',
  })
  const [goalText, setGoalText] = useState(ex?.goal ? (ex.kind === 'time' ? fmtDuration(ex.goal) : String(ex.goal)) : '')
  const p = (patch: Partial<Habit>) => setH(x => ({ ...x, ...patch }))
  const sType = h.schedule.type
  const days = h.schedule.type === 'weekdays' ? h.schedule.days : []
  // помилки показуємо біля полів після спроби зберегти (кнопка завжди активна)
  const [showErr, setShowErr] = useState(false)
  const goalVal = goalText.trim() ? (h.kind === 'time' ? parseDuration(goalText) : Number(goalText.replace(',', '.'))) : undefined
  const nameErr = !h.name.trim() ? 'Введи назву справи' : ''
  const daysErr = h.schedule.type === 'weekdays' && !days.length ? 'Обери хоча б один день' : ''
  // для часу goalVal == null — секунди > 59: помилку вже показує саме поле, тут лише не даємо зберегти
  const goalErr = h.kind !== 'check' && goalText.trim() && (goalVal == null || !Number.isFinite(goalVal) || goalVal <= 0)
    ? (goalVal === Infinity ? 'Завелике число' : h.kind === 'time' ? 'Ціль має бути більшою за нуль' : 'Ціль — число більше нуля, наприклад 5') : ''
  const valid = !nameErr && !daysErr && !goalErr
  const [initial] = useState(() => JSON.stringify({ h, goalText }))
  const dirty = JSON.stringify({ h, goalText }) !== initial

  /** Зберегти без закриття. false — користувач передумав (дата початку) */
  const persist = async (): Promise<boolean> => {
    if (ex && h.createdAt > ex.createdAt) {
      let n = 0
      for (const [k, d] of Object.entries(state.days)) if (k >= ex.createdAt && k < h.createdAt && d.entries[h.id]?.done) n++
      if (n && !(await ask(`${n} ${plural(n, ['відмітка', 'відмітки', 'відміток'])} до ${humanDate(h.createdAt, false)} перестануть рахуватися в стріку й статистиці. Самі відмітки не видаляються. Змінити дату початку?`, { ok: 'Змінити', danger: false }))) return false
    }
    upsertHabit({ ...h, name: h.name.trim(), goal: goalVal && !isNaN(goalVal) ? goalVal : undefined })
    if (h.schedule.type === 'perWeek' && ex && isMandatory(state, ex, today)) update(s => setMandatory(s, h.id, false, today))
    return true
  }
  const save = async () => {
    if (!valid) { setShowErr(true); return }
    if (await persist()) onClose()
  }
  /** Вихід із незбереженими змінами: «Зберегти» / «Не зберігати» / лишитися */
  const leave = async (): Promise<boolean> => {
    if (!dirty) return true
    const r = await askLeave()
    if (r === 'discard') return true
    if (r === 'save') { if (!valid) { setShowErr(true); return false } return persist() }
    return false
  }
  const tryClose = async () => { if (await leave()) onClose() }
  useEffect(() => { if (!dirty) return; leaveGuard.fn = leave; return () => { leaveGuard.fn = null } })

  const allDays = h.schedule.type === 'daily'
  const dayOn = (i: number) => allDays || days.includes(i)
  const toggleDay = (i: number) => {
    const cur = allDays ? [0, 1, 2, 3, 4, 5, 6] : days
    const next = cur.includes(i) ? cur.filter(x => x !== i) : [...cur, i].sort()
    p({ schedule: next.length === 7 ? { type: 'daily' } : { type: 'weekdays', days: next } })
  }
  const WD = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']
  const [goalOpen, setGoalOpen] = useState(!!goalText)
  const kindHint = h.kind === 'check' ? 'Просто галочка: зробив — відмітив.' : h.kind === 'time' ? 'Записуєш, скільки часу — таймером або вручну.' : 'Записуєш число: кілометри, повтори, сторінки.'

  return (
    <Screen title="" onBack={tryClose}>
      <div className="hf">
        <h1 className="hf-title">{ex ? 'Справа' : 'Нова справа'}</h1>
        <input className={'input hf-name' + (showErr && nameErr ? ' invalid' : '')} value={h.name} placeholder="Назва справи" onChange={e => p({ name: e.target.value })} autoFocus={!ex} aria-invalid={!!(showErr && nameErr)} />
        {showErr && nameErr && <div className="field-error" role="alert">{nameErr}</div>}

        <Sec title="Рутина" />
        <Segmented value={h.routine} onChange={(v: Routine) => p({ routine: v })} options={[['morning', 'Ранок'], ['evening', 'Вечір']]} />
        <div className="hf-hint">{h.routine === 'morning' ? 'Показується в ранковому блоці.' : 'Показується у вечірньому блоці.'}</div>

        <Sec title="Що записувати" />
        <Segmented value={h.kind} onChange={(v: HabitKind) => p({ kind: v })} options={[['check', 'Відмітка'], ['time', 'Час'], ['number', 'Число']]} />
        <div className="hf-hint">{kindHint}</div>
        {h.kind === 'time' && <>
          <Segmented value={h.timerMode ?? 'both'} onChange={(v: TimerMode) => p({ timerMode: v })} options={[['timer', 'Таймер'], ['manual', 'Вручну'], ['both', 'Обидва']]} />
        </>}
        {h.kind === 'number' && <input className="input hf-field" value={h.unit ?? ''} placeholder="Одиниця: км, повтори, сторінки" onChange={e => p({ unit: e.target.value })} />}

        {h.kind !== 'check' && <>
          <Sec title="Ціль на день" />
          {!goalOpen ? (
            <button className="hf-add" onClick={() => setGoalOpen(true)}>
              <span className="hf-add-plus">+</span>
              <span><b>Додати ціль</b><span className="hf-add-sub">{h.kind === 'time' ? 'Наприклад, 7:00 — сім хвилин' : `Наприклад, 5${h.unit ? ' ' + h.unit : ''}`}</span></span>
            </button>
          ) : (
            h.kind === 'time'
              ? <DurationInput value={goalText} onChange={setGoalText} autoFocus={!goalText} label="Ціль на день" />
              : <input className="input hf-field" inputMode="decimal" value={goalText} placeholder="Ціль — наприклад, 5" onChange={e => setGoalText(e.target.value)} autoFocus={!goalText} />
          )}
          {showErr && goalErr && !(h.kind === 'time' && goalVal == null) && <div className="field-error" role="alert">{goalErr}</div>}
          <div className="hf-row"><div className="list-main"><div>Значення обовʼязкове</div><div className="hf-hint">вимкнено — галочка без цифри теж рахується</div></div>
            <Switch on={!!h.valueRequired} onChange={v => p({ valueRequired: v })} /></div>
        </>}

        <Sec title="Дні" />
        {sType !== 'perWeek' ? <>
          <div className="hf-hint">Обери дні. В інші дні справа відпочиває — це не пропуск.</div>
          <div className="hf-days">
            {WD.map((d, i) => <button key={d} className={'hf-day' + (dayOn(i) ? ' on' : '')} onClick={() => toggleDay(i)} aria-pressed={dayOn(i)}>{d}</button>)}
          </div>
          {showErr && daysErr && <div className="field-error" role="alert">{daysErr}</div>}
          <div className="hf-hint">{allDays ? 'Щодня' : days.length ? `${days.map(i => WD[i]).join(', ')} · ${days.length} ${plural(days.length, ['день', 'дні', 'днів'])} на тиждень` : 'Обери хоча б один день'}</div>
          <button className="link muted small hf-link" onClick={() => p({ schedule: { type: 'perWeek', n: 3 } })}>Або N разів на тиждень, у будь-які дні</button>
        </> : <>
          <div className="hf-hint">Будь-які дні тижня. Тиждень зараховано, коли зробив N разів.</div>
          <div className="hf-row">
            <div className="list-main"><div>{h.schedule.n} {plural(h.schedule.n, ['раз', 'рази', 'разів'])} на тиждень</div></div>
            <Stepper value={h.schedule.n} min={1} max={7} onChange={v => p({ schedule: { type: 'perWeek', n: v } })} />
          </div>
          <button className="link muted small hf-link" onClick={() => p({ schedule: { type: 'daily' } })}>Обрати конкретні дні</button>
        </>}

        <Sec title="Дата початку" />
        <input className="input hf-field hf-date" type="date" value={h.createdAt} onChange={e => e.target.value && p({ createdAt: e.target.value })} />
        <div className="hf-hint">Статистика рахується з цього дня. Можна обрати майбутню дату — справа зʼявиться тоді.</div>

        {ex && <Breaks h={h} onChange={breaks => p({ breaks: breaks.length ? breaks : undefined })} />}

        <button className="btn primary hf-save" onClick={save}>{ex ? 'Зберегти' : 'Додати справу'}</button>
        {ex && <button className="btn ghost danger" onClick={async () => {
          if (await ask(`Архівувати «${ex.name}»? Справа зникне зі списку, а історія збережеться. Повернути можна в Налаштуваннях → Архів.`)) { update(s => { const x = s.habits.find(y => y.id === ex.id)!; x.archived = true; if (!x.breaks?.some(b => !b.to)) x.breaks = [...(x.breaks ?? []), { from: today }]; setMandatory(s, ex.id, false, today) }); onClose() }
        }}>Архівувати справу</button>}
      </div>
    </Screen>
  )
}
