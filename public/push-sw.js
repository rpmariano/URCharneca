self.addEventListener('push', function (event) {
  let data = {
    title: 'U.R. Charneca Atletismo',
    body: 'Tens um novo aviso da Armada Azul.',
    url: ''
  }
  if (event.data) {
    try {
      data = Object.assign(data, event.data.json())
    } catch {
      data.body = event.data.text()
    }
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: 'icons/icon-192.png',
      tag: data.tag || undefined,
      // O servidor manda caminhos relativos à app (ex.: 'prova/123'); resolve-se no âmbito do SW (/URCharneca/)
      data: { url: new URL(String(data.url || '').replace(/^\/+/, ''), self.registration.scope).href }
    })
  )
})

self.addEventListener('notificationclick', function (event) {
  event.notification.close()
  const targetUrl = (event.notification.data && event.notification.data.url) || self.registration.scope
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (const client of clientList) {
        // Só separadores da app (o âmbito do SW); outros separadores do mesmo domínio não são controlados
        if ('focus' in client && client.url.startsWith(self.registration.scope)) {
          client.navigate(targetUrl)
          return client.focus()
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
    })
  )
})
