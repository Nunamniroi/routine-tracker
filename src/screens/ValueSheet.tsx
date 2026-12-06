import { useState } from 'react'
import { useStore } from '../lib/store'
import { habitStreak, bestValue } from '../lib/streaks'
import { MINS, fmtDuration, humanDate, plural } from '../lib/date'
import { DurationInput, Icon, Sheet, parseDuration } from '../ui/kit'
import { fmtValue, streakLabel } from './Today'
import type { Overlay } from '../App'

export function ValueSheet({ habitId, dateKey, onClose, onOpen }: { habitId: string; dateKey: string; onClose: () => void; onOpen: (o: Overlay) => void }) {
  const { state, today, setEntry, setNote } = useStore()
  const h = state.habits.find(x => x.id === habitId)
  const entry = state.days[dateKey]?.entries[habitId]
  const [text, setText] = useState(() => {
    if (entry?.value == null || !h) return ''
    return h.kind === 'time' ? fmtDuration(entry.value) : String(entry.value)
  })
  const [showErr, setShowErr] = useState(false)
  const [note, setNoteText] = useState(entry?.note ?? '')
  if (!h) return null
  // зберігається одразу, без окремої кнопки; переживає зняття відмітки
  const comment = (
    <>
      <div className="label">Коментар <span className="muted">· необовʼязково</span></div>
      <textarea className="input sheet-note" rows={2} placeholder="Повтори, самопочуття, травми…" value={note} aria-label="Коментар"
        onChange={e => { setNoteText(e.target.value); setNote(dateKey, h.id, e.target.value) }} />
    </>
  )
  const st = habitStreak(state, h, today)
  const best = bestValue(state, h.id)
  const parsed = h.kind === 'time' ? parseDuration(text) : text.trim() ? Number(text.replace(',', '.')) : null
  const valid = parsed != null && Number.isFinite(parsed) && parsed > 0 // QA №8: 400 цифр = Infinity — не число

  const save = () => { if (!valid) { setShowErr(true); return } setEntry(dateKey, h.id, { done: true, value: parsed! }); onClose() }
  // секунди > 59: помилку вже показує саме поле часу — другу не дублюємо
  const err = !showErr || valid || (h.kind === 'time' && text.trim() && parsed == null) ? ''
    : parsed === Infinity ? 'Завелике число' : h.kind === 'time' ? 'Введи час більший за нуль' : 'Введи число більше нуля'

  return (
    <Sheet open onClose={onClose} title={h.name}>
      <div className="muted small sheet-sub">
        <Icon name="flame" size={13} color="var(--fire)" /> {streakLabel(st.count, st.unit)}
        {best != null && <> · рекорд {fmtValue(h, best)}</>}
        {dateKey !== today && <> · {humanDate(dateKey)}</>}
      </div>

      {h.kind === 'check' && comment}
      {h.kind === 'check' && (
        <button className={'btn ' + (entry?.done ? 'ghost' : 'primary')} onClick={() => { setEntry(dateKey, h.id, entry?.done ? null : { done: true }); onClose() }}>
          {entry?.done ? 'Зняти відмітку' : 'Відмітити ✓'}
        </button>
      )}

      {h.kind === 'time' && (
        <>
          {dateKey === today && (
            <button className="btn primary" onClick={() => onOpen({ type: 'timer', habitId: h.id, key: dateKey })}>
              <Icon name="play" size={18} color="var(--on-accent)" /> Таймер
            </button>
          )}
          <div className="label">Або вручну</div>
          <div className="row gap">
            <DurationInput size="big" value={text} onChange={setText} label="Час" />
            <button className="btn primary narrow" onClick={save}>Зберегти</button>
          </div>
          {err && <div className="field-error" role="alert">{err}</div>}
          <div className="chips">
            {[1, 2, 5, 10, 15, 20, 30].map(m => <button key={m} className="chip" onClick={() => setText(String(m))}>{m} {plural(m, MINS)}</button>)}
          </div>
        </>
      )}

      {h.kind === 'number' && (
        <>
          <div className="label">Значення{h.unit ? `, ${h.unit}` : ''}</div>
          <div className="row gap">
            <input className={'input big' + (err ? ' invalid' : '')} inputMode="decimal" placeholder="0" value={text} onChange={e => setText(e.target.value)} aria-invalid={!!err} aria-label={`Значення${h.unit ? ', ' + h.unit : ''}`} />
            <button className="btn primary narrow" onClick={save}>Зберегти</button>
          </div>
          {err && <div className="field-error" role="alert">{err}</div>}
        </>
      )}

      {h.kind !== 'check' && comment}
      {h.kind !== 'check' && !h.valueRequired && !entry?.done && (
        <button className="btn ghost" onClick={() => { setEntry(dateKey, h.id, { done: true }); onClose() }}>Відмітити без цифри</button>
      )}
      {h.kind !== 'check' && entry?.done && (
        <button className="btn ghost danger" onClick={() => { setEntry(dateKey, h.id, null); onClose() }}>Зняти відмітку</button>
      )}
      <div className="sheet-links">
        <button className="sheet-icon" aria-label="Календар справи" onClick={() => onOpen({ type: 'habitCal', habitId: h.id })}><Icon name="cal" size={26} /></button>
        <button className="sheet-icon" aria-label="Налаштування справи" onClick={() => onOpen({ type: 'habit', habitId: h.id })}><Icon name="edit" size={26} /></button>
      </div>
    </Sheet>
  )
}
