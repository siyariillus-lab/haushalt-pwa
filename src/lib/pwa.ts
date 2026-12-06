import { registerSW } from 'virtual:pwa-register'

const CHECK_INTERVAL_MS = 60 * 60 * 1000

/**
 * Registriert den Service Worker. Mit registerType "autoUpdate" wird eine neue Version
 * sofort aktiviert und die Seite neu geladen. Zusätzlich wird stündlich und beim
 * Zurückkehren in die App (visibilitychange) aktiv nach Updates gesucht.
 */
export function setupPWA() {
  if (!('serviceWorker' in navigator)) return
  registerSW({
    immediate: true,
    onRegisteredSW(swUrl, registration) {
      if (!registration) return
      let lastCheck = 0
      const check = async () => {
        if (!navigator.onLine || registration.installing) return
        if (Date.now() - lastCheck < 60_000) return
        lastCheck = Date.now()
        try {
          // Vorab prüfen, ob sw.js erreichbar ist (vermeidet Fehler offline / bei Captive Portals)
          const resp = await fetch(swUrl, { cache: 'no-store', headers: { cache: 'no-store', 'cache-control': 'no-cache' } })
          if (resp.status === 200) await registration.update()
        } catch {
          // offline – ignorieren
        }
      }
      setInterval(check, CHECK_INTERVAL_MS)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void check()
      })
      window.addEventListener('online', () => void check())
    },
  })
}
