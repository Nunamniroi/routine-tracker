// виконується в сторінці: seedState(kind) → state
window.seedState = function (kind) {
  const pad = n => String(n).padStart(2, '0')
  const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const now = Date.now()
  const dk = ts => { const d = new Date(ts); d.setHours(d.getHours() - 4); return fmt(d) }
  const today = dk(now)
  const addD = (k, n) => { const [y, m, d] = k.split('-').map(Number); const x = new Date(y, m - 1, d + n, 12); return fmt(x) }
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const names = [['Холодний душ','morning','time'],['Масаж Живота','morning','check'],['Стояння на цвяхах','morning','time'],['Спорт','morning','check'],['Кіртан ранковий','morning','time'],['Медитація ранкова','morning','time'],['Медитація вечірня','evening','time'],['Кіртан вечірній','evening','time'],['Прогулянка','evening','number'],['Асани','evening','time'],['Лежання на голках','evening','time']]
  const start = kind === 'history' ? addD(today, -75) : today
  const habits = names.map(([name, routine, k], i) => ({ id: 'h' + i, name, routine, kind: k, schedule: { type: 'daily' }, createdAt: start, order: i,
    ...(k === 'time' ? { timerMode: 'both' } : {}), ...(k === 'number' ? { unit: 'км' } : {}), ...(i === 2 ? { goal: 420 } : {}) }))
  if (kind === 'history') {
    habits[3].schedule = { type: 'weekdays', days: [0, 2, 4] }
    habits[9].schedule = { type: 'perWeek', n: 3 }
    habits.push({ id: 'hx', name: 'Стара справа (архів)', routine: 'morning', kind: 'check', schedule: { type: 'daily' }, createdAt: start, order: 20, archived: true })
  }
  const days = {}
  if (kind === 'history') {
    for (let i = 75; i >= 1; i--) {
      const k = addD(today, -i); const entries = {}
      const r = rnd()
      if (i === 40 || i === 41) { days[k] = { entries } ; continue } // порожні дні
      habits.forEach(h => {
        if (h.archived) return
        const p = r < 0.12 ? 0.15 : 0.75
        if (rnd() < p) entries[h.id] = { done: true, ...(h.kind === 'time' ? { value: Math.round(120 + rnd() * 900) } : h.kind === 'number' ? { value: Math.round(rnd() * 80) / 10 } : {}) }
      })
      days[k] = { entries, ...(rnd() < 0.6 ? { mood: 1 + Math.floor(rnd() * 5) } : {}), ...(i % 9 === 0 ? { note: 'Нотатка дня, трохи довша, щоб перевірити перенесення рядків' } : {}) }
    }
    days[today] = { entries: { h0: { done: true, value: 185 }, h1: { done: true } } }
  }
  const H = 3600000, D = 86400000
  const abstains = kind === 'history' ? [
    { id: 'a1', name: 'Алкоголь', startAt: now - 90 * D, order: 0, relapses: [
      { at: now - 70 * D, loggedAt: now - 70 * D, trigger: 'Свято' },
      { at: now - 52 * D, loggedAt: now - 52 * D, trigger: 'Стрес', note: 'важкий день на обʼєкті' },
      { at: now - 51 * D, loggedAt: now - 51 * D, trigger: 'Стрес' },
      { at: now - 20 * D - 5 * H, loggedAt: now - 20 * D, trigger: 'Компанія' },
    ] },
    { id: 'a2', name: 'Травка', startAt: now - 3 * 60000, order: 1, relapses: [{ at: now - 30000, loggedAt: now - 30000 }] },
    { id: 'a3', name: 'Дуже довга назва звички яку я кидаю', startAt: now - 400 * D, order: 2, relapses: [] },
    { id: 'a4', name: 'Солодке', startAt: now - 5 * H, order: 3, relapses: [] },
  ] : []
  const pauses = kind === 'history' ? [{ id: 'p1', from: addD(today, -30), to: addD(today, -27), reason: 'Хвороба' }] : []
  return { version: 1, habits: kind === 'fresh' ? [] : habits, abstains, days, pauses, onboarded: kind !== 'fresh',
    settings: { dayStartHour: 4, remindMorning: { on: true, time: '09:00' }, remindEvening: { on: true, time: '21:00' } } }
}
window.writeState = function (st) {
  return new Promise((res, rej) => {
    const r = indexedDB.open('keyval-store')
    r.onupgradeneeded = () => r.result.createObjectStore('keyval')
    r.onsuccess = () => { const tx = r.result.transaction('keyval', 'readwrite'); tx.objectStore('keyval').put(st, 'routine-tracker-state-v1'); tx.oncomplete = () => { r.result.close(); res(1) }; tx.onerror = rej }
    r.onerror = rej
  })
}
