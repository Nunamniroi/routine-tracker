import { useState } from 'react'
import { useStore } from '../lib/store'
import { abstainStats, activeHabits, dayStatus, fmtSpan, spanShort, globalStreak, habitDots, habitStreak, moodEffects } from '../lib/streaks'
import { glance, habitRatio, pct, sumRatio, yearReview } from '../lib/insights'
import { Flame } from '../ui/Flame'
import { DAYS, WEEKS, WD_SHORT, addDays, fmtKey, monthTitle, plural, weekday, dayKey, humanDate } from '../lib/date'
import { Icon, Segmented } from '../ui/kit'
import type { Overlay } from '../App'
import { moodColor } from '../ui/colors'

type Tab = 'routine' | 'abstain' | 'mood'

export function Stats({ onOpen }: { onOpen: (o: Overlay) => void }) {
  const [tab, setTab] = useState<Tab>('routine')
  return (
    <div className="page">
      <h1>Статистика</h1>
      <Segmented value={tab} onChange={setTab} options={[['routine', 'Рутина'], ['abstain', 'Звички'], ['mood', 'Самопочуття']]} />
      {tab === 'routine' && <RoutineStats onOpen={onOpen} />}
      {tab === 'abstain' && <AbstainStatsView />}
      {tab === 'mood' && <MoodStats onOpen={onOpen} />}
    </div>
  )
}

function useMonth(today: string) {
  const t = new Date(today + 'T12:00:00')
  const [ym, setYm] = useState({ y: t.getFullYear(), m: t.getMonth() })
  const shift = (d: number) => setYm(({ y, m }) => { const n = new Date(y, m + d, 1); return { y: n.getFullYear(), m: n.getMonth() } })
  return { ...ym, shift }
}

function RoutineStats({ onOpen }: { onOpen: (o: Overlay) => void }) {
  const { state, today } = useStore()
  const { y, m, shift } = useMonth(today)
  const g = globalStreak(state, today)
  const first = fmtKey(new Date(y, m, 1, 12))
  const nDays = new Date(y, m + 1, 0).getDate()
  const lead = weekday(first)
  const counts = { full: 0, partial: 0, empty: 0, paused: 0 }
  const cells = Array.from({ length: nDays }, (_, i) => {
    const key = addDays(first, i)
    const st = dayStatus(state, key, today)
    if (st in counts) counts[st as keyof typeof counts]++
    return { key, st, d: i + 1 }
  })
  return (
    <>
      <Glance />
      <div className="card">
        <div className="cal-head">
          <button className="icon-btn" onClick={() => shift(-1)} aria-label="Попередній місяць"><Icon name="chev" /></button>
          <b>{monthTitle(y, m)}</b>
          <button className="icon-btn" onClick={() => shift(1)} aria-label="Наступний місяць"><Icon name="chevr" /></button>
        </div>
        <div className="cal">
          {WD_SHORT.map(w => <div key={w} className="cal-wd">{w}</div>)}
          {Array.from({ length: lead }, (_, i) => <div key={'e' + i} />)}
          {cells.map(c => (
            <button key={c.key} className={`cal-cell ${c.st}`} disabled={c.st === 'future'}
              onClick={() => onOpen({ type: 'day', key: c.key })}>{c.d}</button>
          ))}
        </div>
        <div className="legend">
          <span><i className="dot full" />Повний</span><span><i className="dot partial" />Пощада</span>
          <span><i className="dot empty" />Зрив</span><span><i className="dot paused" />Пауза</span>
        </div>
        <div className="muted small">Стрік {g.count} · рекорд {g.record} · за місяць: повних {counts.full}, пощад {counts.partial}, зривів {counts.empty}</div>
        <div className="muted small">Тапни по дню, щоб змінити відмітки.</div>
      </div>

      <YearCard />
      <AllHabits onOpen={onOpen} />
    </>
  )
}

function Glance() {
  const { state, today } = useStore()
  const g = glance(state, today)
  if (!g.total) return null
  return (
    <div className="card glance">
      <div><b>{g.onStreak}<span className="muted">/{g.total}</span></b><span className="muted small">у стріку</span></div>
      <div><b className={g.litToday === g.todayTotal && g.todayTotal ? 'ok-t' : ''}>{g.litToday}<span className="muted">/{g.todayTotal}</span></b><span className="muted small">зроблено сьогодні</span></div>
      <div><b className={g.atRisk ? 'grace-t' : ''}>{g.atRisk}<span className="muted">/{g.total}</span></b><span className="muted small">під загрозою</span></div>
    </div>
  )
}

const M_NOM = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень']

function YearCard() {
  const { state, today } = useStore()
  const year = Number(today.slice(0, 4))
  const y = yearReview(state, year, today)
  const max = Math.max(1, ...y.months.map(m => m.checkIns))
  const curM = Number(today.slice(5, 7)) - 1
  const NotYet = <span className="muted">Ще ні</span>
  const [more, setMore] = useState(false)
  return (
    <div className="card year">
      <b className="year-title">Твій {year}</b>
      <div className="year-trio">
        <div><b className="fire">{y.consistency != null ? `${y.consistency}%` : '—'}</b><span className="muted small">послідовність</span></div>
        <div><b>{y.checkIns}</b><span className="muted small">{plural(y.checkIns, ['відмітка', 'відмітки', 'відміток'])}</span></div>
        <div><b>{y.activeDays}</b><span className="muted small">{plural(y.activeDays, ['активний день', 'активні дні', 'активних днів'])}</span></div>
      </div>
      {!more && <button className="link small year-more" onClick={() => setMore(true)} aria-expanded={false}>Детальніше <Icon name="chevd" size={14} /></button>}
      {more && <>
      <div className="year-heat">
        {y.months.map(m => {
          const k = m.checkIns / max
          return (
            <div key={m.month} className={'yh' + (m.month > curM ? ' fut' : '') + (k > 0.55 ? ' hot' : '')}
              style={{ background: m.checkIns ? `color-mix(in srgb, var(--fire) ${Math.round(14 + k * 76)}%, var(--s2))` : undefined }}>
              <span>{M_NOM[m.month]}</span><b>{m.checkIns || ''}</b>
            </div>
          )
        })}
      </div>
      <div className="year-grid">
        <div><span className="muted small">Топ-справа</span>{y.topHabit ? <><b>{y.topHabit.n}</b><span className="small ell">{y.topHabit.habit.name}</span></> : NotYet}</div>
        <div><span className="muted small">Найдовший стрік</span>{y.longestStreak ? <><b>{y.longestStreak.n} {plural(y.longestStreak.n, y.longestStreak.unit === 'weeks' ? WEEKS : DAYS)}</b><span className="small ell">{y.longestStreak.habit.name}</span></> : NotYet}</div>
        <div><span className="muted small">Найкращий місяць</span>{y.bestMonth ? <><b>{M_NOM[y.bestMonth.month]}</b><span className="small">{pct(y.bestMonth.ratio)}%</span></> : NotYet}</div>
        <div><span className="muted small">Найтихіший місяць</span>{y.quietestMonth ? <><b>{M_NOM[y.quietestMonth.month]}</b><span className="small">{pct(y.quietestMonth.ratio)}%</span></> : NotYet}</div>
        <div><span className="muted small">Відміток на тиждень</span>{y.perWeek != null ? <b>{String(y.perWeek).replace('.', ',')}</b> : NotYet}</div>
        <div><span className="muted small">Найбільший прогрес</span>{y.mostImproved ? <><b>+{y.mostImproved.diff}%</b><span className="small ell">{y.mostImproved.habit.name}</span></> : NotYet}</div>
        <div className="wide"><span className="muted small">Найбільше повернень після пропуску</span>{y.mostComebacks ? <><b>{y.mostComebacks.n}</b><span className="small ell">{y.mostComebacks.habit.name}</span></> : NotYet}</div>
      </div>
      <button className="link small year-more" onClick={() => setMore(false)} aria-expanded={true}>Згорнути <Icon name="chevu" size={14} /></button>
      </>}
    </div>
  )
}

type Period = '1' | '7' | '30'
function AllHabits({ onOpen }: { onOpen: (o: Overlay) => void }) {
  const { state, today } = useStore()
  const [per, setPer] = useState<Period>('7')
  const hs = activeHabits(state)
  const from = addDays(today, -(Number(per) - 1))
  const rows = hs.map(h => ({ h, r: habitRatio(state, h, from, today, today), st: habitStreak(state, h, today), dots: habitDots(state, h, today, 7) }))
  const total = pct(sumRatio(rows.map(x => x.r)))
  return (
    <>
      <div className="row-between sub-head"><b>Усі справи</b><span className="muted small">тап — календар справи</span></div>
      {!hs.length ? <div className="muted center pad">Ще немає справ — додай їх на екрані «Рутина».</div> : (
        <div className="card">
          <Segmented value={per} onChange={setPer} options={[['1', 'Сьогодні'], ['7', '7 днів'], ['30', '30 днів']]} />
          <div className="all-pct"><b className="fire">{total != null ? `${total}%` : '—'}</b><span className="muted small">послідовність{per === '1' ? ' сьогодні' : ` за ${per} днів`}</span></div>
          <div className="list">
            {rows.map(({ h, r, st, dots }) => {
              const p = pct(r)
              return (
                <button key={h.id} className="ah-row" onClick={() => onOpen({ type: 'habitCal', habitId: h.id })}>
                  <Flame days={st.unit === 'weeks' ? st.count * 7 : st.count} min={20} max={28} />
                  <div className="ah-main">
                    <div className="ell">{h.name}</div>
                    <div className="dots">{dots.map((d, i) => <i key={i} className={'dot ' + d} />)}<span className="muted small ah-pct">{p != null ? `${p}%` : '—'}</span></div>
                  </div>
                  <div className="ah-num"><b className="fire">{st.count}</b><span className="muted small">рекорд {st.record}</span></div>
                  <Icon name="chevr" size={18} color="var(--muted)" />
                </button>
              )
            })}
          </div>
          {rows.some(r => r.dots.includes('break')) && <div className="legend"><span><i className="dot break" />Перерва — не рахується</span></div>}
        </div>
      )}
    </>
  )
}

function AbstainStatsView() {
  const { state, now } = useStore()
  const list = state.abstains.filter(a => !a.archived)
  if (!list.length) return <div className="muted center pad">Ще немає звичок.</div>
  const all = list.map(a => ({ a, st: abstainStats(a, now) }))
  const thisM = all.reduce((s, x) => s + x.st.relapsesThisMonth, 0)
  const prevM = all.reduce((s, x) => s + x.st.relapsesPrevMonth, 0)
  const longest = Math.max(...all.map(x => fmtSpan(x.st.recordMs).days))
  const d = new Date(now)
  const nDays = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  return (
    <>
      <div className="card row-between">
        <div><div className="muted small">Зривів цього місяця</div><div className="big-num sm">{thisM}</div><div className={'small ' + (thisM <= prevM ? 'ok-t' : 'bad-t')}>проти {prevM} минулого</div></div>
        <div className="right"><div className="muted small">Найдовша серія</div><div className="big-num sm fire">{longest}</div><div className="muted small">{plural(longest, DAYS)}</div></div>
      </div>
      {all.map(({ a, st }) => {
        const relDays = new Set(a.relapses.filter(r => new Date(r.at).getMonth() === d.getMonth() && new Date(r.at).getFullYear() === d.getFullYear()).map(r => new Date(r.at).getDate()))
        const s0 = new Date(a.startAt); s0.setHours(0, 0, 0, 0)
        const startDay = s0.getFullYear() === d.getFullYear() && s0.getMonth() === d.getMonth() ? s0.getDate() : s0 < d ? 1 : 99
        return (
          <div className="card" key={a.id}>
            <div className="row-between"><b>{a.name}</b><span className={(st.isRecord ? 'fire b' : 'b') + ' nowrap'}>зараз {spanShort(st.currentMs, true)}</span></div>
            <div className="trio">
              <div><div className="muted small">Рекорд</div><b>{spanShort(st.recordMs, true)}</b></div>
              <div><div className="muted small">Зривів за місяць</div><b>{st.relapsesThisMonth}</b></div>
              <div><div className="muted small">Середня серія</div><b>{st.avgSeriesMs != null ? spanShort(st.avgSeriesMs, true) : '—'}</b></div>
            </div>
            <div className="strip">{Array.from({ length: nDays }, (_, i) => <i key={i} className={relDays.has(i + 1) ? 'bad' : i + 1 <= d.getDate() && i + 1 >= startDay ? 'ok' : ''} />)}</div>
            <TriggerList a={a} />
          </div>
        )
      })}
    </>
  )
}

function TriggerList({ a }: { a: { relapses: { trigger?: string }[] } }) {
  const m: Record<string, number> = {}
  a.relapses.forEach(r => { if (r.trigger) m[r.trigger] = (m[r.trigger] ?? 0) + 1 })
  const e = Object.entries(m).sort((x, y) => y[1] - x[1])
  if (!e.length) return null
  return <div className="muted small">Тригери: {e.map(([k, v]) => `${k} ×${v}`).join(', ')}</div>
}

function MoodStats({ onOpen }: { onOpen: (o: Overlay) => void }) {
  const { state, today, now } = useStore()
  const [showAll, setShowAll] = useState(false)
  const notes = Object.entries(state.days).filter(([, l]) => l.note?.trim()).sort((a, b) => (a[0] < b[0] ? 1 : -1))
  const d = new Date(now)
  const first = fmtKey(new Date(d.getFullYear(), d.getMonth(), 1, 12))
  const n = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  const pts: { i: number; v: number }[] = []
  for (let i = 0; i < n; i++) { const v = state.days[addDays(first, i)]?.mood; if (v) pts.push({ i, v }) }
  const avg = pts.length ? pts.reduce((s, p) => s + p.v, 0) / pts.length : null
  const effects = moodEffects(state, today)
  const W = 320, H = 110
  const x = (i: number) => 8 + (i / (n - 1)) * (W - 16)
  const y = (v: number) => H - 8 - ((v - 1) / 4) * (H - 16)
  void dayKey
  return (
    <>
      <div className="card">
        <div className="row-between"><b>Самопочуття · цей місяць</b><span className="fire b">{avg ? `середнє ${avg.toFixed(1)}` : ''}</span></div>
        {pts.length >= 2 ? (
          <svg viewBox={`0 0 ${W} ${H}`} className="mood-chart">
            {[1, 3, 5].map(v => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} stroke="var(--s2)" />)}
            <path d={pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i)} ${y(p.v)}`).join('')} fill="none" stroke="var(--fire)" strokeWidth="2" strokeLinejoin="round" />
            {pts.map(p => <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r="4" fill={moodColor(p.v)} />)}
          </svg>
        ) : <div className="muted small pad">Оцінюй день на екрані «Рутина» — тут зʼявиться графік.</div>}
      </div>
      <div className="row-between sub-head"><b>Нотатки</b><span className="muted small">{notes.length ? notes.length : ''}</span></div>
      {notes.length ? <div className="card list">
        {(showAll ? notes : notes.slice(0, 10)).map(([k, l]) => (
          <button className="list-row note-row" key={k} onClick={() => onOpen({ type: 'day', key: k })}>
            <div className="list-main">
              <div className="row-between small"><span className="muted">{humanDate(k)}</span>{l.mood ? <span className="mood-mini" style={{ background: moodColor(l.mood) }}>{l.mood}</span> : null}</div>
              <div className="note-text">{l.note}</div>
            </div>
          </button>
        ))}
        {!showAll && notes.length > 10 && <button className="link small" onClick={() => setShowAll(true)}>Показати всі ({notes.length})</button>}
      </div> : <div className="muted small pad">Нотатки з картки «Як день?» зʼявляться тут.</div>}
      <div className="row-between sub-head"><b>Що впливає</b><span className="muted small">середнє: з / без</span></div>
      {effects.length ? effects.map(e => (
        <div className="card row-between" key={e.habit.id}>
          <div><div>{e.habit.name}</div><div className="muted small">{e.withAvg.toFixed(1)} з нею · {e.withoutAvg.toFixed(1)} без</div></div>
          <span className={'badge ' + (Math.abs(e.diff) < 0.05 ? '' : e.diff > 0 ? 'done' : 'bad')}>{Math.abs(e.diff) < 0.05 ? '0.0' : (e.diff > 0 ? '+' : '−') + Math.abs(e.diff).toFixed(1)}</span>
        </div>
      )) : <div className="muted small pad">Потрібно хоча б 3 дні з практикою і 3 без неї з оцінкою самопочуття.</div>}
      <div className="muted small">Кореляція, а не доказ — але закономірність видно.</div>
    </>
  )
}
