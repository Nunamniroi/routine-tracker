// Типографіка переносів: замінюємо окремі пробіли нерозривними, щоб рядок не рвався в негарних місцях.
// Заміна завжди «пробіл → нерозривний пробіл» (довжина тексту та сама), тож її можна застосовувати до вузлів DOM.
const NB = ' '
// короткі прийменники, сполучники й частки «прилипають» до наступного слова: «на ⏎ цвяхах» → «⏎ на цвяхах»
// лише найкоротші: довші частки («ще не») склеювали б у вузьких колонках довгі нерозривні ланцюжки
const SHORT = ['а', 'в', 'у', 'і', 'й', 'з', 'із', 'зі', 'о', 'об', 'до', 'на', 'та', 'по', 'за', 'чи']
const reShort = new RegExp(`(^|[\\s«("“—\\u00A0])(${SHORT.join('|')}) (?=\\S)`, 'giu')

export function typo(s: string): string {
  if (!s.includes(' ')) return s
  let r = s
  for (let i = 0; i < 2; i++) r = r.replace(reShort, (_m, a: string, w: string) => a + w + NB) // двічі — для «а не з»
  r = r
    .replace(/(\d) (?=[^\s\d·—–\-|/(])/gu, '$1' + NB) // число + одиниця: «14 днів», «1 з 1», «12 листопада»
    .replace(/(\S) (?=[—–](\s|$))/gu, '$1' + NB) // тире не починає рядок
    .replace(/ (?=\d{1,2}:\d{2}\b)/gu, NB) // час не відривається: «листопада · 06:30»
    .replace(/ ·(?=\u00A0\d{1,2}:\d{2}\b)/gu, NB + '·') // і «·» перед часом — разом з датою
    .replace(/(^|\s)(пн|вт|ср|чт|пт|сб|нд), (?=\d)/giu, '$1$2,' + NB) // «чт, 12 листопада»
    .replace(/(\d\u00A0\p{L}+) (?=\d{4}\b)/gu, '$1' + NB) // «28 жовтня 2025»
  // Кінець тексту — лише якщо це справді кінець (без пробілу): шматок перед <b>…</b> не чіпаємо,
  // інакше разом з наступним елементом виходить довгий нерозривний ланцюжок.
  if (!/\s$/.test(r)) {
    r = r.replace(/(\S) (\d{1,3}(?:[.,:]\d+)?%?)$/u, '$1' + NB + '$2') // коротке число в кінці — зі словом перед ним: «середнє 1.0», «рекорд 28»
    // коротке останнє слово не лишається саме в рядку (у реченнях; два слова, як «активних днів», можуть перенестися)
    if (r.trim().split(/\s+/).length >= 3) r = r.replace(/(\S) ([^\s]{1,4})$/u, '$1' + NB + '$2')
  }
  return r
}

// Застосовує typo до тексту на сторінці й до всього, що React додає чи змінює пізніше.
// Сусідні текстові вузли обробляємо разом: React розбиває «{n} з {m}» на кілька вузлів.
function fixEl(el: Element) {
  if (el.closest('input, textarea, script, style, [data-raw]')) return
  let run: Text[] = []
  const flush = () => {
    if (!run.length) return
    const full = run.map(t => t.data).join('')
    const out = typo(full)
    if (out !== full) {
      let pos = 0
      for (const t of run) { const part = out.slice(pos, pos + t.data.length); pos += t.data.length; if (part !== t.data) t.data = part }
    }
    run = []
  }
  el.childNodes.forEach(n => { if (n.nodeType === 3) run.push(n as Text); else flush() })
  flush()
}
function fixTree(n: Node) {
  if (n.nodeType === 3) { if (n.parentElement) fixEl(n.parentElement); return }
  if (n.nodeType !== 1) return
  const el = n as Element
  fixEl(el)
  el.querySelectorAll('*').forEach(fixEl)
}
export function startTypographer(root: HTMLElement) {
  fixTree(root)
  new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'characterData') { if (m.target.parentElement) fixEl(m.target.parentElement) }
      else { m.addedNodes.forEach(fixTree); if (m.target.nodeType === 1) fixEl(m.target as Element) }
    }
  }).observe(root, { subtree: true, childList: true, characterData: true })
}
