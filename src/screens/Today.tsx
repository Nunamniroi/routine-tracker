import { DEMO } from '../lib/demo'
import { useEffect, useRef, useState } from 'react'
import { DndContext, DragOverlay, MouseSensor, TouchSensor, closestCenter, useDroppable, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { justDragged, markDragEnd } from '../ui/dragGuard'
import { useStore } from '../lib/store'
import { activeHabits, dayNeed, dayParts, globalStreak, habitStreak, isPaused, isScheduled, bestValue, isMandatory } from '../lib/streaks'
import type { Habit, Routine } from '../lib/types'
import { DAYS, addDays, fmtDuration, humanDate, plural } from '../lib/date'
import { Icon, showToast } from '../ui/kit'
import { MoodCard } from './MoodCard'
import { Flame } from '../ui/Flame'
import type { Overlay } from '../App'

export function fmtValue(h: Habit, v?: number): string {
  if (v == null) return ''
  if (h.kind === 'time') return fmtDuration(v)
  return `${Math.round(v * 100) / 100} ${h.unit ?? ''}`.trim()
}

export function streakLabel(n: number, unit: 'days' | 'weeks') {
  return unit === 'weeks' ? `${n} ${plural(n, ['тиждень', 'тижні', 'тижнів'])}` : `${n} ${plural(n, DAYS)}`
}

let openRowClose: (() => void) | null = null
let swipedAt = 0

export function HabitRow({ h, dateKey, onOpen, hint }: { h: Habit; dateKey: string; onOpen: (o: Overlay) => void; hint?: boolean }) {
  const { state, today, setEntry } = useStore()
  const entry = state.days[dateKey]?.entries[h.id]
  const st = habitStreak(state, h, today)
  const done = !!entry?.done
  const grace = st.status === 'grace' && !done
  const best = h.kind !== 'check' ? bestValue(state, h.id) : null
  const isPr = isMandatory(state, h, dateKey)

  const toggle = () => {
    if (justDragged()) return
    if (done) {
      setEntry(dateKey, h.id, null)
      // знята відмітка з записаним часом/числом — даємо повернути, щоб значення не загубилось
      if (entry?.value != null) { const back = entry; showToast(`Відмітку знято: ${h.name}`, () => setEntry(dateKey, h.id, back)) }
    }
    else if (h.valueRequired && h.kind !== 'check') onOpen({ type: 'value', habitId: h.id, key: dateKey })
    else setEntry(dateKey, h.id, { done: true, value: entry?.value })
  }

  let meta: string
  if (grace) meta = 'пощада — зроби сьогодні'
  else {
    meta = streakLabel(st.count, st.unit)
    if (h.schedule.type === 'perWeek') meta += ` · ${h.schedule.n} ${plural(h.schedule.n, ['раз', 'рази', 'разів'])} на тиждень`
    if (best != null && h.kind === 'time') meta += ` · рекорд ${fmtDuration(best)}`
  }

  // свайп уліво — налаштування справи; тап по назві — сторінка справи з календарем
  const SW = 70
  const wrap = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const acts = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const g = useRef({ x0: 0, y0: 0, base: 0, off: 0, mode: 'idle' as 'idle' | 'swipe' | 'scroll' })
  const paint = (off: number, anim: boolean) => {
    if (!row.current || !acts.current) return
    row.current.style.transition = anim ? 'transform .22s cubic-bezier(.2,.8,.2,1)' : 'none'
    row.current.style.transform = off ? `translateX(${off}px)` : ''
    acts.current.style.opacity = String(Math.min(1, -off / 50))
    acts.current.style.pointerEvents = off < -SW / 2 ? 'auto' : 'none'
  }
  const setO = (v: boolean) => { setOpen(v); paint(v ? -SW : 0, true); if (v) openRowClose?.(); openRowClose = v ? () => { setOpen(false); paint(0, true) } : null }
  useEffect(() => {
    if (!open) return
    const onDown = (e: Event) => { if (!wrap.current?.contains(e.target as Node)) { setOpen(false); paint(0, true); openRowClose = null } }
    document.addEventListener('touchstart', onDown, { passive: true }); document.addEventListener('mousedown', onDown)
    return () => { document.removeEventListener('touchstart', onDown); document.removeEventListener('mousedown', onDown) }
  }, [open])
  // одноразовий натяк: рядок виїжджає вліво, показує значок, і повертається
  useEffect(() => {
    if (!hint) return
    try { if (localStorage.getItem('swipe-hint')) return } catch { return }
    const done = () => { try { localStorage.setItem('swipe-hint', '1') } catch { /* empty */ } }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { done(); return }
    const t1 = setTimeout(() => paint(-SW, true), 900)
    const t2 = setTimeout(() => { paint(0, true); done() }, 2100)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [hint]) // eslint-disable-line react-hooks/exhaustive-deps
  const ts = (e: React.TouchEvent) => { const t = e.touches[0]; g.current = { x0: t.clientX, y0: t.clientY, base: open ? -SW : 0, off: open ? -SW : 0, mode: 'idle' } }
  const tm = (e: React.TouchEvent) => {
    const t = e.touches[0], st = g.current
    const dx = t.clientX - st.x0, dy = t.clientY - st.y0
    if (st.mode === 'idle') { if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) st.mode = 'swipe'; else if (Math.abs(dy) > 10) st.mode = 'scroll' }
    if (st.mode !== 'swipe') return
    st.off = Math.max(-SW - 24, Math.min(0, st.base + dx)); paint(st.off, false)
  }
  const te = () => { const st = g.current; if (st.mode === 'swipe') { swipedAt = Date.now(); setO(st.off < -SW / 2) } st.mode = 'idle' }
  const tapBody = () => {
    if (justDragged() || Date.now() - swipedAt < 350) return
    if (open) { setO(false); return }
    onOpen({ type: 'habitCal', habitId: h.id })
  }

  return (
    <div className="hrow-wrap" ref={wrap} onTouchStart={ts} onTouchMove={tm} onTouchEnd={te} onTouchCancel={te}>
      <div className="hrow-acts" ref={acts} style={{ opacity: 0, pointerEvents: 'none' }}>
        <button className="hrow-act" aria-label="Налаштування справи" onClick={() => { setO(false); onOpen({ type: 'habit', habitId: h.id }) }}><Icon name="edit" size={28} /></button>
      </div>
    <div ref={row} className={'hrow' + (grace ? ' grace' : '') + (isPr ? ' mand' : '')}>
      <button className={'check' + (done ? ' done' : grace ? ' grace' : '')} onClick={toggle} aria-label={`${done ? 'Зняти відмітку' : 'Відмітити'}: ${h.name}`} aria-pressed={done}>
        {done && <Icon name="check" size={16} color="var(--on-accent)" />}
      </button>
      <button className="hrow-body" onClick={tapBody}>
        <div className="hrow-name">{h.name}</div>
        <div className={'hrow-meta' + (grace ? ' grace' : '')}>
          {grace ? <Icon name="heart" size={15} color="var(--grace)" /> : <Flame days={st.unit === 'weeks' ? st.count * 7 : st.count} min={18} max={32} active={done} />}
          <span>{meta}</span>
        </div>
      </button>
      {h.kind !== 'check' && (
        <button className={'pill' + (entry?.value != null ? ' filled' : '')}
          onClick={() => h.kind === 'time' && entry?.value == null && h.timerMode !== 'manual' && dateKey === today
            ? onOpen({ type: 'timer', habitId: h.id, key: dateKey })
            : onOpen({ type: 'value', habitId: h.id, key: dateKey })}>
          {entry?.value != null ? fmtValue(h, entry.value) : h.kind === 'time' ? (h.timerMode !== 'manual' && dateKey === today ? '▶ Старт' : '+ час') : `+ ${h.unit ?? ''}`}
        </button>
      )}
    </div>
    </div>
  )
}

function SortableRow({ h, dateKey, onOpen, hint }: { h: Habit; dateKey: string; onOpen: (o: Overlay) => void; hint?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: h.id })
  return (
    <div ref={setNodeRef} className="sortable" {...attributes} {...listeners}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.3 : 1 }}>
      <HabitRow h={h} dateKey={dateKey} onOpen={onOpen} hint={hint} />
    </div>
  )
}

function Section({ routine, habits, onOpen, collapsed, onToggle, dragging, hintId }: { routine: Routine; habits: Habit[]; onOpen: (o: Overlay) => void; collapsed: boolean; onToggle: () => void; dragging: boolean; hintId?: string }) {
  const { state, today } = useStore()
  const { setNodeRef, isOver } = useDroppable({ id: routine })
  const doneN = habits.filter(h => state.days[today]?.entries[h.id]?.done).length
  const isM = routine === 'morning'
  const need = dayNeed(state, today)
  const gl = need.goal[routine]
  // Одна плашка: скільки зараховано до мінімуму рутини. Пріоритетні рахуються першими, тож «1 з 1» без
  // пріоритетної не буде; що саме лишилось — показує банер угорі та обведені картки. Окремий рядок
  // «пріоритетних …» дублював це число і рвав заголовок на кілька рядків.
  const goalOk = gl.req > 0 ? need[routine] === 0 : doneN === habits.length
  const cnt = gl.req > 0 ? `${gl.req - need[routine]} з ${gl.req}` : `${doneN} з ${habits.length}`
  const badge = <span className={'badge ' + (goalOk ? 'done' : (gl.req > 0 ? gl.req - need[routine] : doneN) ? 'part' : 'none')}>{goalOk ? '✓ ' : ''}{cnt}</span>
  if (!habits.length && !dragging) return null
  if (collapsed && !dragging) {
    return (
      <button className="collapsed" onClick={onToggle} aria-label={`${isM ? 'Ранок' : 'Вечір'}: ${cnt}, розгорнути`}>
        <Icon name={isM ? 'sun' : 'moon'} size={20} color={isM ? 'var(--morning)' : 'var(--evening)'} />
        <span className="collapsed-title">{isM ? 'Ранок' : 'Вечір'}</span>
        {badge}
        <span className="spacer" />
        <span className="muted small">розгорнути</span>
        <Icon name="chevd" size={18} color="var(--muted)" />
      </button>
    )
  }
  return (
    <div className={'section' + (dragging && isOver ? ' drop-over' : '')} ref={setNodeRef}>
      <button className="section-head" onClick={onToggle} disabled={dragging} aria-label={`${isM ? 'Ранок' : 'Вечір'}: ${cnt}, згорнути`}>
        <Icon name={isM ? 'sun' : 'moon'} size={20} color={isM ? 'var(--morning)' : 'var(--evening)'} />
        <span className="section-title">{isM ? 'Ранок' : 'Вечір'}</span>
        {badge}
        <span className="spacer" />
        <Icon name="chevu" size={16} color="var(--muted)" />
      </button>
      <SortableContext id={routine} items={habits.map(h => h.id)} strategy={verticalListSortingStrategy}>
        {habits.map(h => <SortableRow key={h.id} h={h} dateKey={today} onOpen={onOpen} hint={h.id === hintId} />)}
      </SortableContext>
      {dragging && !habits.length && <div className="drop-empty">Перетягни сюди</div>}
    </div>
  )
}

export function Today({ onOpen }: { onOpen: (o: Overlay) => void }) {
  const { state, today, now } = useStore()
  const g = globalStreak(state, today)
  const p = dayParts(state, today)
  const paused = isPaused(state, today)
  const all = activeHabits(state)
  const vis = (r: Routine) => all.filter(h => h.routine === r && (isScheduled(h, today) || state.days[today]?.entries[h.id]?.done))
  const morning = vis('morning')
  const evening = vis('evening')
  const hour = new Date(now).getHours()
  const eveningFirst = hour >= 15 || hour < state.settings.dayStartHour
  const morningAllDone = morning.length > 0 && morning.every(h => state.days[today]?.entries[h.id]?.done)
  const [manual, setManual] = useState<Record<Routine, boolean | undefined>>({ morning: undefined, evening: undefined })
  // авто-згортання вирішуємо лише при відкритті екрана — щоб секція не зникала з-під пальця
  const [autoCollapse] = useState(() => eveningFirst && p.morningDone > 0 || morningAllDone)
  const morningCollapsed = manual.morning ?? autoCollapse
  const eveningCollapsed = manual.evening ?? false
  const toggle = (r: Routine, cur: boolean) => setManual(m => ({ ...m, [r]: !cur }))

  const { update } = useStore()
  const [drag, setDrag] = useState<{ id: string; items: Record<Routine, string[]> } | null>(null)
  const [dragLearned, setDragLearned] = useState(() => { try { return !!localStorage.getItem('drag-hint-done') } catch { return false } })
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } }),
  )
  const base: Record<Routine, string[]> = { morning: morning.map(h => h.id), evening: evening.map(h => h.id) }
  const cur = drag?.items ?? base
  const byId = (id: string) => all.find(h => h.id === id)!
  const findC = (id: string, items: Record<Routine, string[]>): Routine | null =>
    id === 'morning' || id === 'evening' ? id : items.morning.includes(id) ? 'morning' : items.evening.includes(id) ? 'evening' : null

  const onDragStart = (e: DragStartEvent) => { setDrag({ id: String(e.active.id), items: base }); navigator.vibrate?.(25) }
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || !drag) return
    const id = String(active.id), overId = String(over.id)
    setDrag(d => {
      if (!d) return d
      const a = findC(id, d.items), o = findC(overId, d.items)
      if (!a || !o || a === o) return d
      const from = d.items[a].filter(x => x !== id)
      const idx = d.items[o].indexOf(overId)
      const to = [...d.items[o]]
      to.splice(idx < 0 ? to.length : idx, 0, id)
      return { ...d, items: { ...d.items, [a]: from, [o]: to } }
    })
  }
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    markDragEnd()
    if (!drag) return
    let items = drag.items
    const id = String(active.id)
    if (over) {
      const a = findC(id, items), o = findC(String(over.id), items)
      if (a && a === o) {
        const oi = items[a].indexOf(id), ni = items[a].indexOf(String(over.id))
        if (ni >= 0 && oi !== ni) items = { ...items, [a]: arrayMove(items[a], oi, ni) }
      }
    }
    setDrag(null)
    if (JSON.stringify(items) === JSON.stringify(base)) return
    // перше вдале перетягування — підказка «Утримуй справу…» більше не потрібна
    if (!dragLearned) { setDragLearned(true); try { localStorage.setItem('drag-hint-done', '1') } catch { /* empty */ } }
    update(s => {
      const shown = new Set([...items.morning, ...items.evening])
      const hidden = (r: Routine) => s.habits.filter(h => !h.archived && h.routine === r && !shown.has(h.id)).sort((x, y) => x.order - y.order).map(h => h.id)
      const finalM = [...items.morning, ...hidden('morning')]
      const finalE = [...items.evening, ...hidden('evening')]
      let k = 0
      for (const hid of finalM) { const h = s.habits.find(x => x.id === hid)!; h.routine = 'morning'; h.order = k++ }
      for (const hid of finalE) { const h = s.habits.find(x => x.id === hid)!; h.routine = 'evening'; h.order = k++ }
    })
  }

  const need = dayNeed(state, today)
  // нагадування — банер, що зʼявляється в час з налаштувань (ранковий і вечірній)
  const d = new Date(now)
  const nowMin = d.getHours() * 60 + d.getMinutes() + (d.getHours() < state.settings.dayStartHour ? 1440 : 0) // після півночі — ще «сьогодні»
  const toMin = (t: string) => { const [hh, mm] = t.split(':').map(Number); return hh * 60 + (mm || 0) }
  const remindM = state.settings.remindMorning, remindE = state.settings.remindEvening
  const reminderOn = (remindM.on && nowMin >= toMin(remindM.time)) || (remindE.on && nowMin >= toMin(remindE.time))
  const showEveningNudge = !paused && !g.todayFull && reminderOn && need.total > 0
  // банер є лише там, де до заповнення дня вже висіло попередження (нагадування або «вчора неповний»)
  const bannerSlot = reminderOn || g.prevPartial
  const q = (l: string[]) => l.map(n => `«${n}»`)
  const needParts: string[] = need.prio.map(p => p.need >= p.names.length ? q(p.names).join(' + ')
    : `${p.need === 1 ? 'одна' : p.need} з ${q(p.names).join(p.names.length === 2 ? ' чи ' : ', ')}`)
  const pM = need.prio.find(x => x.routine === 'morning')?.need ?? 0
  const pE = need.prio.find(x => x.routine === 'evening')?.need ?? 0
  const optM = need.morning - pM, optE = need.evening - pE
  const and = needParts.length ? 'ще ' : ''
  if (optM) needParts.push(`${and}${optM} ${plural(optM, ['ранкова', 'ранкові', 'ранкових'])}`)
  if (optE) needParts.push(`${and}${optE} ${plural(optE, ['вечірня', 'вечірні', 'вечірніх'])}`)
  const extra = need.total - need.morning - need.evening
  if (extra > 0) needParts.push(needParts.length ? `ще ${extra} ${extra === 1 ? 'будь-яка' : 'будь-які'}` : `${extra} ${plural(extra, ['справа', 'справи', 'справ'])}`)
  const order: Routine[] = eveningFirst ? ['evening', 'morning'] : ['morning', 'evening']
  // натяк на свайп — першому видимому рядку першої розгорнутої секції
  const firstOpen = order.find(r => !(r === 'morning' ? morningCollapsed : eveningCollapsed) && cur[r].length)
  const hintId = firstOpen ? cur[firstOpen][0] : undefined

  if (!all.length) return <Empty onOpen={onOpen} />

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="muted">{humanDate(today)}{DEMO && <span className="demo-chip">Демо</span>}</div>
          <h1>Рутина</h1>
          <button className="link small" onClick={() => onOpen({ type: 'day', key: addDays(today, -1) })}><Icon name="edit" size={14} /> Відмітити вчора</button>
        </div>
        <button className="icon-btn" onClick={() => onOpen({ type: 'settings' })} aria-label="Налаштування"><Icon name="gear" size={24} color="var(--muted)" /></button>
      </div>

      <div className="card streak-card">
        <div>
          <div className="muted small">Загальний стрік</div>
          <div className="streak-num">
            <Flame days={g.count} min={32} max={58} />
            <span className="big-num fire">{g.count}</span>
            <span className="muted">{plural(g.count, DAYS)}</span>
          </div>
          {g.todayFull && !bannerSlot
            ? <div className="small ok-t b"><Icon name="check" size={13} /> День зараховано · рекорд {g.record}</div>
            : <div className="muted small">Рекорд — {g.record} {plural(g.record, DAYS)}</div>}
        </div>
        <div className="parts">
          <div className={'part' + (p.morningDone ? ' ok-m' : '')}><Icon name="sun" size={16} /> Ранок {need.goal.morning.req ? `${Math.min(need.goal.morning.done, need.goal.morning.req)}/${need.goal.morning.req}` : `${p.morningDone}/${p.morningTotal}`}</div>
          <div className={'part' + (p.eveningDone ? ' ok-e' : '')}><Icon name="moon" size={16} /> Вечір {need.goal.evening.req ? `${Math.min(need.goal.evening.done, need.goal.evening.req)}/${need.goal.evening.req}` : `${p.eveningDone}/${p.eveningTotal}`}</div>
        </div>
      </div>

      {paused && !g.todayFull && <div className="banner pause"><Icon name="snow" size={20} /> <div><b>Пауза</b><div className="small">Пропуск сьогодні не рахується. Виконаєш день — стрік +1</div></div></div>}
      {!paused && g.graceWarning && !g.todayFull && (
        <div className="banner grace"><Icon name="heart" size={20} /> <div><b>Вчора неповний день</b><div className="small">Сьогодні потрібен повний — інакше стрік обнулиться</div></div></div>
      )}
      {showEveningNudge && (
        <div className="banner evening"><Icon name="bell" size={20} /> <div>
          <b>{p.morningDone + p.eveningDone ? 'День ще не зараховано' : 'Сьогодні ще нічого не відмічено'}</b>
          <div className="small">До повного дня ще: {needParts.join(' + ')}</div>
        </div></div>
      )}
      {/* «День зараховано» займає місце попереджувального банера, щоб список не стрибав під пальцем */}
      {g.todayFull && (bannerSlot || paused) && <div className="banner ok"><Icon name="check" size={20} /> <div><b>День зараховано</b><div className="small">Стрік +1</div></div></div>}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setDrag(null); markDragEnd() }}>
        {order.map(r => {
          const list = cur[r].map(byId).filter(Boolean)
          const col = r === 'morning' ? morningCollapsed : eveningCollapsed
          return <Section key={r} routine={r} habits={list} collapsed={col} onToggle={() => toggle(r, col)} onOpen={onOpen} dragging={!!drag} hintId={hintId} />
        })}
        <DragOverlay>
          {drag ? <div className="drag-ghost"><HabitRow h={byId(drag.id)} dateKey={today} onOpen={() => {}} /></div> : null}
        </DragOverlay>
      </DndContext>
      {!drag && !dragLearned && <div className="muted small center hint">Утримуй справу, щоб перетягнути</div>}

      <MoodCard dateKey={today} />

      <button className="dashed" onClick={() => onOpen({ type: 'habit', habitId: null })}><Icon name="plus" size={18} /> Додати справу</button>
    </div>
  )
}

function Empty({ onOpen }: { onOpen: (o: Overlay) => void }) {
  return (
    <div className="page empty">
      <div className="page-head">
        <h1>Рутина</h1>
        <button className="icon-btn" onClick={() => onOpen({ type: 'settings' })} aria-label="Налаштування"><Icon name="gear" size={24} color="var(--muted)" /></button>
      </div>
      <div className="empty-icon"><Icon name="flame" size={64} color="var(--border)" /></div>
      <h2>Почнемо з малого</h2>
      <p className="muted center">Додай 1–3 справи на ранок і 1–3 на вечір.<br />Більше — потім, коли втягнешся.</p>
      <button className="btn primary" onClick={() => onOpen({ type: 'habit', habitId: null })}>+ Додати першу справу</button>
    </div>
  )
}
