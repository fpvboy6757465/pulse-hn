/**
 * Регистрирует service worker и просит его закэшировать уже загруженные
 * ресурсы, чтобы приложение открывалось офлайн уже после первого визита.
 */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return

  window.addEventListener('load', () => {
    const swUrl = new URL('sw.js', document.baseURI).toString()
    navigator.serviceWorker
      .register(swUrl)
      .then(async (registration) => {
        await navigator.serviceWorker.ready
        const active = registration.active ?? navigator.serviceWorker.controller
        if (!active) return
        const resources = performance
          .getEntriesByType('resource')
          .map((entry) => entry.name)
          .filter((url) => url.startsWith(window.location.origin))
        active.postMessage({ type: 'CACHE_URLS', urls: [window.location.href, ...resources] })
      })
      .catch((error: unknown) => {
        console.warn('Service worker не зарегистрирован:', error)
      })
  })
}
