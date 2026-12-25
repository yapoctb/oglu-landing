// Форма заказа: POST на Netlify Function → сообщение в личку Telegram.
(function () {
  var ENDPOINT = 'https://oglu-order-api.netlify.app/.netlify/functions/order'
  var modal = document.getElementById('order-modal')
  var form = document.getElementById('order-form')
  if (!modal || !form) return
  var status = modal.querySelector('.order-status')
  var submit = form.querySelector('[type=submit]')
  var itemField = form.querySelector('[name=item]')
  var itemsField = form.querySelector('[name=items]')

  function open(item, fromCart) {
    if (fromCart && window.OgluCart) {
      var lines = window.OgluCart.linesText()
      if (lines && itemsField) itemsField.value = lines + ' — итого ' + window.OgluCart.money(window.OgluCart.total())
      else if (itemsField) itemsField.value = ''
      if (itemField) itemField.value = lines ? 'Из корзины' : ''
    } else {
      if (itemsField) itemsField.value = ''
      if (itemField) itemField.value = item || ''
    }
    status.textContent = ''
    modal.hidden = false
    var first = form.querySelector('[name=name]')
    if (first) setTimeout(function () { first.focus() }, 50)
  }
  function close() { modal.hidden = true }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-order], [data-order-checkout]')
    if (btn) {
      e.preventDefault()
      open(btn.dataset.item, btn.hasAttribute('data-order-checkout'))
      return
    }
    if (e.target.closest('[data-order-close]')) close()
  })
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) close() })

  form.addEventListener('submit', async function (e) {
    e.preventDefault()
    var body = Object.fromEntries(new FormData(form).entries())
    if (!body.name || !body.phone) return
    submit.disabled = true
    status.textContent = 'Отправляем…'
    var res = null
    try {
      var r = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(body),
      })
      var res = await r.json()
      if (!r.ok || !res.ok) throw new Error('Не удалось отправить заказ')
      if (body.items && window.OgluCart) window.OgluCart.clear()
      status.textContent = 'Заказ отправлен! Скоро свяжемся с вами.'
      form.reset()
    } catch (err) {
      status.textContent = res.error === 'rate_limited'
        ? 'Слишком много заявок подряд. Подождите немного и попробуйте ещё раз.'
        : 'Не получилось отправить. Попробуйте ещё раз или напишите в Telegram @o83pb18.'
    } finally {
      submit.disabled = false
    }
  })
})()
