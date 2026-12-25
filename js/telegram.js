// Лёгкая интеграция с Telegram Mini App. На обычном браузере не делает ничего.
(function () {
  var inTelegram = !!window.TelegramWebviewProxy ||
    !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.telegramWebviewProxy)
  if (!inTelegram) return

  function init() {
    var tg = window.Telegram && window.Telegram.WebApp
    if (!tg) return
    try { tg.ready(); tg.expand() } catch (e) {}
    try {
      var dark = document.documentElement.dataset.theme === 'dark' ||
        (!localStorage.getItem('site-theme') && matchMedia('(prefers-color-scheme: dark)').matches)
      var color = dark ? '#080b08' : '#e9ede6'
      tg.setHeaderColor(color)
      tg.setBackgroundColor(color)
    } catch (e) {}
    try {
      var home = document.querySelector('.brand') && document.querySelector('.brand').href
      var path = location.pathname.replace(/\/$/, '')
      var isHome = path === '' || /(^|\/)index\.html$|\/(oglu-landing)?$/.test(path) && !path.includes('/product/')
      if (tg.BackButton) {
        if (!isHome) {
          tg.BackButton.show()
          tg.BackButton.onClick(function () { if (history.length > 1) history.back(); else if (home) location.href = home })
        } else tg.BackButton.hide()
      }
    } catch (e) {}
  }

  if (window.Telegram && window.Telegram.WebApp) return init()
  var s = document.createElement('script')
  s.src = 'https://telegram.org/js/telegram-web-app.js'
  s.onload = init
  document.head.appendChild(s)
})()
