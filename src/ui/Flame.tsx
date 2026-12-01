import { useId } from 'react'

// Вогник еволюціонує разом із серією: більше язиків полум'я, яскравіші кольори, іскри. Після 100 днів — без змін.
export const FLAME_STEPS = [1, 3, 7, 14, 30, 60, 100]
const STEPS = FLAME_STEPS

export function flameStage(days: number) {
  return STEPS.filter(n => days >= n).length // 0..7
}

const P = {
  main: 'M16 2C17 7 24 11 24 19.5 24 25 20.4 29 16 29S8 25 8 19.5C8 14 12 11 13.5 6.5 14.5 9.5 15.5 11 16.5 11.5 16.8 8 16.5 5 16 2Z',
  core: 'M16 14C18.5 17 20 19 20 22 20 25 18.2 27 16 27S12 25 12 22.5C12 20 14 18.5 15 16.5 15.5 18 16 18.5 16.8 18.8 16.8 17 16.6 15.5 16 14Z',
  hot: 'M16 19.5C17.4 21 18 22.2 18 23.6 18 25.2 17.1 26.2 16 26.2S14 25.2 14 23.8C14 22.5 15 21.6 15.5 20.6 15.8 21.3 16.1 21.5 16.5 21.6 16.6 21 16.4 20.2 16 19.5Z',
  lowL: 'M10.5 28C6 26 4.2 22 5.3 17 6.2 19.3 7.6 20.4 9.2 21 8.6 23.6 9.3 26 10.5 28Z',
  lowR: 'M21.5 28C26 26 27.8 22 26.7 17 25.8 19.3 24.4 20.4 22.8 21 23.4 23.6 22.7 26 21.5 28Z',
  highL: 'M10 17.5C7 14 7.3 9.8 9.8 6.5 9.9 9.6 11 11.6 12.6 12.8Z',
  highR: 'M22 17.5C25 14 24.7 9.8 22.2 6.5 22.1 9.6 21 11.6 19.4 12.8Z',
  farL: 'M7 24C3.2 21.5 2.4 16.5 4.2 12.5 5 15.3 6.4 16.8 8.4 17.6Z',
  farR: 'M25 24C28.8 21.5 29.6 16.5 27.8 12.5 27 15.3 25.6 16.8 23.6 17.6Z',
}
// [верх, середина, низ] градієнта; колір ядра
const PAL: [string, string, string, string][] = [
  ['#9AA0AA', '#9AA0AA', '#9AA0AA', '#9AA0AA'], // 0 — ще нема серії
  ['#FF9A4A', '#F2672A', '#C94A1E', '#FFB766'], // 1 — жарина
  ['#FFB547', '#FF7A22', '#E9501A', '#FFD45A'], // 3 — ядро
  ['#FFBF3F', '#FF7417', '#E84716', '#FFDC62'], // 7 — три язики
  ['#FFD54A', '#FF7A12', '#E5401A', '#FFE680'], // 14 — п'ять язиків, сяйво
  ['#FFE04F', '#FF6A0E', '#D8301A', '#FFF1A0'], // 30 — сім язиків і жар під полум'ям
  ['#FFF06A', '#FF8A12', '#E2401A', '#9BE3FF'], // 60 — синє гаряче ядро
  ['#FFF59A', '#FF9A1A', '#FF3D2E', '#B8ECFF'], // 100 — вогнище з ореолом
]

export function Flame({ days, min, max, active = true }: { days: number; min: number; max: number; active?: boolean }) {
  const id = useId().replace(/:/g, '')
  const st = flameStage(days)
  const size = Math.round(st === 0 ? min * 0.9 : min + (max - min) * (st - 1) / 6)
  const [top, mid, bot, core] = PAL[active ? st : 0]
  const dim = !active && st > 0
  const glow = st >= 4 && active ? `drop-shadow(0 0 ${2 + (st - 3) * 2}px ${st >= 6 ? 'rgba(255,200,90,' : 'rgba(255,110,30,'}${(0.25 + st * 0.06).toFixed(2)}))` : undefined
  const sparks = st >= 4 ? [0, 0, 0, 0, 1, 2, 3, 5][st] : 0
  return (
    <span className={'flame s' + st} style={{ width: size, height: size, filter: glow, opacity: dim ? 0.55 : 1 }} title={days >= 1 ? `${days}` : undefined}>
      <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id={'g' + id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={top} /><stop offset=".55" stopColor={mid} /><stop offset="1" stopColor={bot} />
          </linearGradient>
          <radialGradient id={'c' + id} cx=".5" cy=".78" r=".65">
            <stop offset="0" stopColor={st >= 6 ? '#FFFFFF' : core} /><stop offset={st >= 6 ? '.45' : '1'} stopColor={st >= 6 ? core : top} />{st >= 6 && <stop offset="1" stopColor={top} />}
          </radialGradient>
          <radialGradient id={'p' + id} cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor={st >= 6 ? '#FFE27A' : '#FF8A2A'} stopOpacity=".95" /><stop offset=".6" stopColor="#FF5A14" stopOpacity=".55" /><stop offset="1" stopColor="#FF3D14" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={'h' + id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#FFE680" /><stop offset=".5" stopColor="#FF9A3C" stopOpacity=".5" /><stop offset="1" stopColor="#FFE680" />
          </linearGradient>
        </defs>
        {st >= 7 && <circle cx="16" cy="16" r="15" fill="none" stroke={`url(#h${id})`} strokeWidth="1.6" className="halo" />}
        {st === 0 ? (
          <path d={P.main} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" style={{ color: 'var(--muted)' }} />
        ) : (
          <>
            {st >= 5 && <ellipse className="pool" cx="16" cy="29.2" rx={st >= 7 ? 13 : 11.5} ry="2.4" fill={`url(#p${id})`} />}
            <g className="flame-body">
              {st >= 5 && <><path className="t fl" d={P.farL} fill={`url(#g${id})`} /><path className="t fr" d={P.farR} fill={`url(#g${id})`} /></>}
              {st >= 4 && <><path className="t hl" d={P.highL} fill={`url(#g${id})`} /><path className="t hr" d={P.highR} fill={`url(#g${id})`} /></>}
              {st >= 3 && <><path className="t ll" d={P.lowL} fill={`url(#g${id})`} /><path className="t lr" d={P.lowR} fill={`url(#g${id})`} /></>}
              <path className="t m" d={P.main} fill={`url(#g${id})`} />
              {st >= 2 && <path d={P.core} fill={`url(#c${id})`} opacity={st >= 4 ? 1 : 0.9} />}
              {st >= 6 && <path d={P.hot} fill="#FFFFFF" opacity={st >= 7 ? 0.95 : 0.8} />}
            </g>
          </>
        )}
        {Array.from({ length: sparks }, (_, i) => {
          const pos = [[25, 6], [7.5, 5], [27.5, 12], [4.5, 11], [20, 1.5]][i]
          return st >= 7 && i % 2 === 0
            ? <path key={i} className={'spark sp' + i} d={`M${pos[0]} ${pos[1] - 2}Q${pos[0] + .3} ${pos[1] - .3} ${pos[0] + 2} ${pos[1]} ${pos[0] + .3} ${pos[1] + .3} ${pos[0]} ${pos[1] + 2} ${pos[0] - .3} ${pos[1] + .3} ${pos[0] - 2} ${pos[1]} ${pos[0] - .3} ${pos[1] - .3} ${pos[0]} ${pos[1] - 2}Z`} fill="#FFF3B0" />
            : <circle key={i} className={'spark sp' + i} cx={pos[0]} cy={pos[1]} r={i % 2 ? 0.8 : 1} fill={top} />
        })}
      </svg>
    </span>
  )
}
