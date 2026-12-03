import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/onest/400.css'
import '@fontsource/onest/500.css'
import '@fontsource/onest/600.css'
import '@fontsource/onest/700.css'
import '@fontsource/unbounded/600.css'
import './styles.css'
import App from './App'
import { Crash } from './ui/Crash'
import { startTypographer } from './lib/typo'
import { isolateDemoStorage } from './lib/demo'

// Нова версія підтягується у фоні й раніше вмикалась лише з наступного запуску. Якщо оновлення
// прийшло одразу після старту (до 15 с) — перезапускаємо сторінку, щоб одразу була нова версія.
// Пізніше не перезапускаємо: користувач може бути посеред форми; версія ввімкнеться при наступному запуску.
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  const started = performance.now()
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || performance.now() - started > 15000) return
    reloaded = true
    location.reload()
  })
}

isolateDemoStorage()
startTypographer(document.body)
createRoot(document.getElementById('root')!).render(<StrictMode><Crash><App /></Crash></StrictMode>)
