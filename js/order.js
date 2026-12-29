// Форма заказа: POST на Netlify Function → сообщение в личку Telegram.
// Расчёт доставки: публичный тарификатор Почты России (object=4030, Посылка).
(function () {
  var ENDPOINT = 'https://oglu-order-api.netlify.app/.netlify/functions/order'
  var TARIFF_URL = 'https://tariff.pochta.ru/v2/calculate/tariff/delivery'
  var FROM_INDEX = '121099'
  var modal = document.getElementById('order-modal')
  var form = document.getElementById('order-form')
  if (!modal || !form) return
  var status = modal.querySelector('.order-status')
  var submit = form.querySelector('[type=submit]')
  var itemField = form.querySelector('[name=item]')
  var itemsField = form.querySelector('[name=items]')
  var indexField = form.querySelector('[name=index]')
  var estimate = document.getElementById('delivery-estimate')
  var massPromise = null
  var lastEstimate = ''
  var timer = null
  var controller = null

  function base() {
    var brand = document.querySelector('.brand')
    return brand ? brand.href : location.origin + '/'
  }
  function loadMass() {
    if (massPromise) return massPromise
    massPromise = fetch(new URL('data/shop.json', base()), { cache: 'no-store' })
      .then(function (r) { return r.json() })
      .then(function (d) {
        var m = {}
        ;(d.products || []).forEach(function (p) { m[String(p.id).toLowerCase()] = Number(p.petg_mass_g) || 60 })
        ;(d.details || []).forEach(function (p) { m[String(p.id).toLowerCase()] = Number(p.petg_mass_g) || 20 })
        return m
      })
      .catch(function () { return {} })
    return massPromise
  }
  function estimateWeight(item, fromCart) {
    return loadMass().then(function (mass) {
      if (fromCart && window.OgluCart) {
        var rows = window.OgluCart.items()
        if (rows.length) {
          var grams = rows.reduce(function (sum, row) {
            return sum + (mass[String(row.id).toLowerCase()] || 60) * row.qty
          }, 0)
          return Math.max(100, Math.min(20000, Math.round(grams + 100)))
        }
      }
      if (item) {
        var k = String(item).trim().toLowerCase()
        var found = mass[k] || Object.keys(mass).find(function (id) { return id === k || k.includes(id) })
        if (found) return Math.max(100, Math.round(mass[found] + 100))
      }
      return 300
    })
  }
  function setEstimate(main, note) {
    estimate.textContent = ''
    estimate.appendChild(document.createTextNode(main))
    if (note) {
      var small = document.createElement('small')
      small.textContent = note
      estimate.appendChild(small)
    }
    estimate.hidden = false
  }
  function calc(to, weight) {
    if (controller) controller.abort()
    controller = new AbortController()
    var url = TARIFF_URL + '?json&object=4030&from=' + FROM_INDEX +
      '&to=' + encodeURIComponent(to) + '&weight=' + weight + '&closed=1'
    setEstimate('Считаем доставку из ' + FROM_INDEX + '…', '')
    return fetch(url, { signal: controller.signal })
      .then(function (r) { return r.json() })
      .then(function (d) {
        if (d.errors && d.errors.length) throw new Error('tariff')
        var price = Number(d.paynds || d.pay || 0) / 100
        if (!(price > 0)) throw new Error('empty')
        var min = d.delivery && d.delivery.min
        var max = d.delivery && d.delivery.max
        var days = min ? (min === max ? min + ' дн.' : min + '–' + max + ' дн.') : 'срок уточним'
        setEstimate('≈ ' + Math.round(price) + ' ₽ · ' + days,
          'Почта России, посылка из ' + FROM_INDEX + ' · примерная стоимость')
        lastEstimate = '≈ ' + Math.round(price) + ' ₽, ' + days + ' (Почта России, из ' + FROM_INDEX + ')'
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return
        setEstimate('Не удалось рассчитать автоматически', 'Уточним стоимость доставки при подтверждении')
        lastEstimate = ''
      })
  }
  function refreshEstimate() {
    clearTimeout(timer)
    var to = indexField ? String(indexField.value).replace(/\D/g, '') : ''
    if (to.length !== 6) {
      if (controller) controller.abort()
      estimate.hidden = true
      lastEstimate = ''
      return
    }
    var weight = estimateWeight(modal.dataset.orderItem, modal.dataset.orderCart === '1')
    timer = setTimeout(function () { weight.then(function (w) { calc(to, w) }) }, 450)
  }
  if (indexField) {
    indexField.addEventListener('input', function () {
      var digits = String(indexField.value).replace(/\D/g, '').slice(0, 6)
      if (indexField.value !== digits) indexField.value = digits
      refreshEstimate()
    })
  }

  function open(item, fromCart) {
    modal.dataset.orderItem = item || ''
    modal.dataset.orderCart = fromCart ? '1' : ''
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
    estimate.hidden = true
    lastEstimate = ''
    modal.hidden = false
    var first = form.querySelector('[name=name]')
    if (first) setTimeout(function () { first.focus() }, 50)
    refreshEstimate()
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
    if (lastEstimate) body.delivery = lastEstimate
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
      estimate.hidden = true
      lastEstimate = ''
    } catch (err) {
      status.textContent = res && res.error === 'rate_limited'
        ? 'Слишком много заявок подряд. Подождите немного и попробуйте ещё раз.'
        : 'Не получилось отправить. Попробуйте ещё раз или напишите в Telegram @o83pb18.'
    } finally {
      submit.disabled = false
    }
  })
})()
