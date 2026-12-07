import { useState } from 'react'
import { useStore } from '../lib/store'
import { bestValue, habitStreak, isMandatory, valuesSeries } from '../lib/streaks'
import { habitDay, habitRatio, pct } from '../lib/insights'
import { WD_SHORT, addDays, fmtDuration, fmtKey, humanDate, monthTitle, plural, weekday } from '../lib/date'
import { Icon, Screen } from '../ui/kit'
import { Flame } from '../ui/Flame'
import { fmtValue } from './Today'
import type { Overlay } from '../App'

/** Календар однієї справи: стрік, рекорд, % виконання, місяць по днях. Тап по дню — відмітка за цей день. */
export function HabitCal({ habitId, onClose, onOpen }: { habitId: string; onClose: () => void; onOpen: (o: Overlay) => void }) {
  const { state, today } = useStore()
  const h = state.habits.find(x => x.id === habitId)
  const t = new Date(today + 'T12:00:00')
  const [ym, setYm] = useState({ y: t.getFullYear(), m: t.getMonth() })
  if (!h) return null
  const shift = (d: number) => setYm(({ y, m }) => { const n = new Date(y, m + d, 1); return { y: n.getFullYear(), m: n.getMonth() } })

  const st = habitStreak(state, h, today)
  const all = habitRatio(state, h, h.createdAt, today, today)
  const p = pct(all)
  const isPr = isMandatory(state, h, today)
  const unitW = st.unit === 'weeks'

  const first = fmtKey(new Date(ym.y, ym.m, 1, 12))
  const nDays = new Date(ym.y, ym.m + 1, 0).getDate()
  const lead = weekday(first)
  const cells = Array.from({ length: nDays }, (_, i) => {
    const key = addDays(first, i)
    return { key, st: habitDay(state, h, key, today), d: i + 1, note: !!state.days[key]?.entries[h.id]?.note }
  })
  const monthDone = cells.filter(c => c.st === 'done').length
  const canNext = fmtKey(new Date(ym.y, ym.m + 1, 1, 12)) <= today

  return (
    <Screen title={h.name} onBack={onClose}
      right={<button className="icon-btn" onClick={() => onOpen({ type: 'habit', habitId: h.id })} aria-label="Налаштування справи"><Icon name="edit" size={26} /></button>}>
      <div className="card hc-top">
        <div className="hc-stat">
          <div className="hc-num fire"><Flame days={unitW ? st.count * 7 : st.count} min={22} max={30} /><span className="num">{st.count}</span></div>
          <div className="muted small">{unitW ? 'тижнів зараз' : 'зараз'}</div>
        </div>
        <div className="hc-stat"><div className="hc-num"><span className="num">{st.record}</span></div><div className="muted small">рекорд</div></div>
        <div className="hc-stat"><div className="hc-num"><span className="num">{p != null ? `${p}%` : '—'}</span></div><div className="muted small">виконання</div></div>
        <div className="hc-sub muted small">
          {h.schedule.type === 'perWeek'
            ? `${h.schedule.n} ${plural(h.schedule.n, ['раз', 'рази', 'разів'])} на тиждень · з ${new Date(h.createdAt + 'T12:00:00').toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}`
            : `${all.done} з ${Math.round(all.expected)} ${plural(Math.round(all.expected), ['дня', 'днів', 'днів'])} · з ${new Date(h.createdAt + 'T12:00:00').toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}`}
          {isPr && <> · пріоритетна</>}
        </div>
      </div>

      <div className="card">
        <div className="cal-head">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Попередній місяць"><Icon name="chev" /></button>
          <b>{monthTitle(ym.y, ym.m)}</b>
          <button className="icon-btn" onClick={() => shift(1)} disabled={!canNext} aria-label="Наступний місяць"><Icon name="chevr" color={canNext ? 'currentColor' : 'var(--s2)'} /></button>
        </div>
        <div className="cal hcal">
          {WD_SHORT.map(w => <div key={w} className="cal-wd">{w}</div>)}
          {Array.from({ length: lead }, (_, i) => <div key={'e' + i} />)}
          {cells.map(c => (
            <button key={c.key} data-key={c.key} className={`hc-cell ${c.st}${c.key === today ? ' is-today' : ''}${c.note ? ' has-note' : ''}`} disabled={c.st === 'future'}
              onClick={() => onOpen({ type: 'value', habitId: h.id, key: c.key })}>{c.d}</button>
          ))}
        </div>
        <div className="legend">
          <span><i className="hc-dot done" />Виконано</span>
          <span><i className="hc-dot missed" />Пропуск</span>
          <span><i className="hc-dot open" />Сьогодні</span>
          <span><i className="hc-dot paused" />Пауза</span>
          {!!h.breaks?.length && <span><i className="hc-dot break" />Перерва</span>}
          <span><i className="hc-dot cmt" />Коментар</span>
        </div>
        <div className="muted small">За місяць: {monthDone} {plural(monthDone, ['раз', 'рази', 'разів'])}. Тапни по дню, щоб відмітити або зняти.</div>
      </div>

      {h.kind !== 'check' && <ValuesCard habitId={h.id} />}

      <NotesCard habitId={h.id} onOpen={onOpen} />

      <div className="note small">Один пропуск поспіль стрік не ламає, два — обнуляють. Дні поза розкладом, паузи й перерви справи не рахуються.</div>
    </Screen>
  )
}

function ValuesCard({ habitId }: { habitId: string }) {
  const { state, today } = useStore()
  const h = state.habits.find(x => x.id === habitId)!
  const vals = valuesSeries(state, habitId, today, 14)
  const max = Math.max(1, ...vals.map(v => v ?? 0))
  const best = bestValue(state, habitId)
  const filled = vals.filter((v): v is number => v != null)
  const avg = filled.length ? filled.reduce((s, x) => s + x, 0) / filled.length : null
  const sum = filled.reduce((s, x) => s + x, 0)
  return (
    <div className="card">
      <div className="row-between wrap"><b>Значення · 14 днів</b><span className="muted small">рекорд <b className="fire">{best != null ? fmtValue(h, best) : '—'}</b></span></div>
      <div className="bars">
        {vals.map((v, i) => <div key={i} className={'barv' + (i === vals.length - 1 ? ' last' : '') + (v == null ? ' none' : '')} style={{ height: v ? `${(v / max) * 100}%` : '3px' }} />)}
      </div>
      <div className="muted small">середнє {avg != null ? fmtValue(h, avg) : '—'} · всього {h.kind === 'time' ? fmtDuration(sum) : fmtValue(h, sum)}</div>
    </div>
  )
}

/** Усі коментарі до справи, нові зверху. Тап — відкрити той день (дописати чи виправити). */
function NotesCard({ habitId, onOpen }: { habitId: string; onOpen: (o: Overlay) => void }) {
  const { state } = useStore()
  const h = state.habits.find(x => x.id === habitId)!
  const [showAll, setShowAll] = useState(false)
  const notes = Object.entries(state.days)
    .map(([k, d]) => [k, d.entries[habitId]] as const)
    .filter(([, e]) => e?.note?.trim())
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
  return (
    <>
      <div className="row-between sub-head"><b>Коментарі</b><span className="muted small">{notes.length || ''}</span></div>
      {notes.length ? <div className="card list hc-notes">
        {(showAll ? notes : notes.slice(0, 10)).map(([k, e]) => (
          <button className="list-row note-row" key={k} onClick={() => onOpen({ type: 'value', habitId, key: k })}>
            <div className="list-main">
              <div className="muted small">{humanDate(k)}{' · '}{e!.done ? (e!.value != null ? fmtValue(h, e!.value) : 'зроблено') : 'не зроблено'}</div>
              <div className="note-text">{e!.note}</div>
            </div>
          </button>
        ))}
        {!showAll && notes.length > 10 && <button className="link small" onClick={() => setShowAll(true)}>Показати всі ({notes.length})</button>}
      </div> : <div className="muted small pad">Коментар додається у вікні справи: тапни по дню в календарі чи по значенню на «Рутині».</div>}
    </>
  )
}
