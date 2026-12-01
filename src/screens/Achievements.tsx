import { useState } from 'react'
import { useStore } from '../lib/store'
import { achId, nextMilestone, resetAchievements, tierOf, titleOf, trackKey, tracks, type Achievement, type Tier, type Track } from '../lib/achievements'
import { DAYS, plural } from '../lib/date'
import { Flame, FLAME_STEPS } from '../ui/Flame'
import { Icon, Segmented } from '../ui/kit'
import { ask } from '../ui/confirm'

const WEEKS: [string, string, string] = ['тиждень', 'тижні', 'тижнів']
/** родовий відмінок після «до»: до 21 дня, до 30 днів */
const genWord = (n: number, unit: 'days' | 'weeks') => (n % 10 === 1 && n % 100 !== 11) ? (unit === 'weeks' ? 'тижня' : 'дня') : (unit === 'weeks' ? 'тижнів' : 'днів')
export const unitWord = (n: number, unit: 'days' | 'weeks') => plural(n, unit === 'weeks' ? WEEKS : DAYS)

export function Badge({ n, unit, tier, locked, size = 64 }: { n: number; unit: 'days' | 'weeks'; tier: Tier; locked?: boolean; size?: number }) {
  return (
    <div className={`badge-medal ${locked ? 'locked' : tier}`} style={{ width: size, height: size }}>
      <span className="medal-num" style={{ fontSize: size * (n >= 1000 ? 0.22 : n >= 100 ? 0.28 : 0.38) }}>{n}</span>
      <span className="medal-unit" style={{ fontSize: Math.max(9, size * (unit === 'weeks' ? 0.13 : 0.15)) }}>{unitWord(n, unit)}</span>
    </div>
  )
}

function TrackCard({ t, earned, defaultOpen, onReset }: { t: Track; earned: Record<string, number>; defaultOpen?: boolean; onReset: () => void }) {
  const [open, setOpen] = useState(!!defaultOpen)
  const has = (n: number) => t.current >= n
  const got = t.milestones.filter(has)
  const last = got[got.length - 1]
  const next = nextMilestone(t)
  const shown = [...got, ...t.milestones.filter(n => !has(n)).slice(0, 2)]
  const pct = next ? Math.min(1, t.current / next) : 1
  return (
    <div className="card ach-card">
      <button className="ach-head" onClick={() => setOpen(!open)}>
        {last
          ? <Badge n={last} unit={t.unit} tier={tierOf(last, t.unit)} size={46} />
          : <Badge n={next ?? 1} unit={t.unit} tier="bronze" locked size={46} />}
        <div className="ach-head-main">
          <div className="ach-name">{t.name}</div>
          <div className="muted small">
            {next ? <>до {next} {genWord(next, t.unit)} — ще {next - t.current}</> : 'усе здобуто 🔥'}{t.best > t.current ? <> · рекорд {t.best}</> : null}
          </div>
          {next && <div className="bar thin"><div className="bar-fill fire" style={{ width: `${Math.max(2, pct * 100)}%` }} /></div>}
        </div>
        <span className="ach-count">{got.length}/{t.milestones.length}</span>
        <Icon name={open ? 'chevu' : 'chevd'} size={18} color="var(--muted)" />
      </button>
      {open && (<>
        <div className="medals">
          {shown.map(n => (
            <div className="medal-cell" key={n}>
              <Badge n={n} unit={t.unit} tier={tierOf(n, t.unit)} locked={!has(n)} size={56} />
              <span className={'medal-title' + (has(n) ? '' : ' muted')}>{titleOf(n, t.unit)}</span>
            </div>
          ))}
        </div>
        <button className="link small reset-ach" onClick={async () => {
          if (await ask(`Скинути досягнення «${t.name}»? Відлік почнеться з нуля, історія відміток не зміниться.`)) onReset()
        }}><Icon name="undo" size={14} /> Скинути досягнення</button>
      </>)}
    </div>
  )
}

type Tab = 'habit' | 'abst'

export function AchievementsScreen() {
  const { state, today, now, update } = useStore()
  const [tab, setTab] = useState<Tab>('habit')
  const reset = (key: string) => update(s => resetAchievements(s, key))
  const earned = state.achievements ?? {}
  const ts = tracks(state, today, Math.max(now, Date.now()))
  const total = ts.reduce((s, t) => s + t.milestones.length, 0)
  const got = ts.reduce((s, t) => s + t.milestones.filter(n => t.current >= n).length, 0)
  const lastEntry = Object.entries(earned).sort((a, b) => b[1] - a[1] || Number(b[0].split(':')[2]) - Number(a[0].split(':')[2]))
    .map(([id]) => { const [scope, refId, n] = id.split(':'); const t = ts.find(x => x.scope === scope && x.refId === refId); return t ? { t, n: Number(n) } : null })
    .find(Boolean)
  const list = ts.filter(t => t.scope === tab)
  const globalTrack = ts.find(t => t.scope === 'global')

  return (
    <div className="page">
      <h1>Досягнення</h1>
      <div className="card row-between">
        <div>
          <div className="muted small">Здобуто</div>
          <div className="big-num sm">{got}<span className="muted small"> / {total}</span></div>
          {lastEntry && <div className="muted small">Останнє: {titleOf(lastEntry.n, lastEntry.t.unit)} · {lastEntry.t.name}</div>}
        </div>
        <Icon name="trophy" size={40} color="var(--grace)" />
      </div>
      {globalTrack && <TrackCard t={globalTrack} earned={earned} onReset={() => reset(trackKey('global', ''))} />}
      <Segmented value={tab} onChange={setTab} options={[['habit', 'Справи'], ['abst', 'Не роблю']]} />
      {list.length
        ? list.map(t => <TrackCard key={t.scope + t.refId} t={t} earned={earned} onReset={() => reset(trackKey(t.scope, t.refId))} />)
        : <div className="muted center pad">{tab === 'habit'
          ? 'Ще немає справ. Додай справу на екрані «Сьогодні» — першу медаль отримаєш за 1 день поспіль.'
          : 'Ще немає звичок «не роблю». Додай її у вкладці «Не роблю» — першу медаль отримаєш за добу без зриву.'}</div>}
    </div>
  )
}

export function Celebration({ a, more, onClose }: { a: Achievement; more: number; onClose: () => void }) {
  return (
    <div className="celebrate" onClick={onClose}>
      <div className="celebrate-card" onClick={e => e.stopPropagation()}>
        <div className="muted small b">НОВЕ ДОСЯГНЕННЯ</div>
        <div className="celebrate-medal"><Badge n={a.n} unit={a.unit} tier={a.tier} size={120} /></div>
        {a.unit === 'days' && FLAME_STEPS.includes(a.n) && a.n > 1 && (
          <div className="new-flame"><Flame days={a.n} min={64} max={64} /><span className="b">Новий вогник!</span></div>
        )}
        <h2>{a.title}</h2>
        <p className="muted center">{a.scope === 'global' ? 'Загальний стрік' : a.name} — {a.n} {unitWord(a.n, a.unit)}{a.scope === 'abst' ? ' без зриву' : ' поспіль'}</p>
        {more > 0 && <p className="muted small center">і ще {more} {plural(more, ['досягнення', 'досягнення', 'досягнень'])}</p>}
        <button className="btn primary" onClick={onClose}>Круто 🔥</button>
      </div>
    </div>
  )
}
