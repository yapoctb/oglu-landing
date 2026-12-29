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
  var indexNote = modal.querySelector('[data-index-note]')
  var estimate = document.getElementById('delivery-estimate')
  var massPromise = null
  var lastEstimate = ''
  var timer = null
  var controller = null
  var GEO_ENDPOINT = 'https://oglu-order-api.netlify.app/.netlify/functions/geo'
  var addressField = form.querySelector('[name=address]')
  var suggest = modal.querySelector('[data-address-suggest]')
  var mapToggle = modal.querySelector('[data-map-toggle]')
  var mapWrap = modal.querySelector('[data-address-map]')
  var mapCanvas = modal.querySelector('[data-address-map-canvas]')
  var yandexLink = modal.querySelector('[data-yandex-link]')
  var suggestTimer = null
  var suggestController = null
  var map = null
  var marker = null
  var indexManual = false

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
      indexManual = true
      refreshEstimate()
    })
  }
  if (addressField) {
    addressField.addEventListener('input', function () { searchAddress() })
    addressField.addEventListener('blur', function () { setTimeout(function () { suggest.hidden = true }, 200) })
  }

  function geo(mode, params) {
    if (suggestController) suggestController.abort()
    suggestController = new AbortController()
    var qs = new URLSearchParams(params)
    qs.set('mode', mode)
    var key = String(window.YANDEX_MAPS_KEY || '').trim()
    if (key) qs.set('key', key)
    return fetch(GEO_ENDPOINT + '?' + qs.toString(), { signal: suggestController.signal })
      .then(function (r) { return r.json() })
      .catch(function () { return { ok: false } })
  }
  function setIndexNote(text) {
    if (!indexNote) return
    indexNote.textContent = text || ''
    indexNote.hidden = !text
  }
  function applyGeo(result, lat, lon, force) {
    if (!result || result.ok === false) return
    var text = result.short || result.display || ''
    if (text && addressField) addressField.value = text
    var code = String(result.postcode || '').replace(/\D/g, '')
    var precise = result.level === 'house' || result.level === 'street'
    if (code.length === 6 && precise && indexField && (force || !indexManual)) {
      indexField.value = code
      refreshEstimate()
      setIndexNote(result.level === 'house'
        ? 'Индекс определён по дому — можно уточнить вручную'
        : 'Индекс определён по улице — уточните по дому')
    } else if (force) {
      setIndexNote('Точка не привязана к дому или улице — укажите индекс вручную')
    }
    if (marker && window.ymaps && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
      marker.geometry.setCoordinates([Number(lat), Number(lon)])
      if (map) map.setCenter([Number(lat), Number(lon)])
    }
    if (yandexLink && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
      yandexLink.href = 'https://yandex.ru/maps/?ll=' + Number(lon) + ',' + Number(lat) +
        '&z=16&pt=' + Number(lon) + ',' + Number(lat) + ',pm2rdm'
      yandexLink.hidden = false
    }
    suggest.hidden = true
  }
  function searchAddress() {
    clearTimeout(suggestTimer)
    var q = addressField ? addressField.value.trim() : ''
    if (!suggest) return
    if (q.length < 4) { suggest.hidden = true; return }
    suggestTimer = setTimeout(function () {
      geo('search', { q: q }).then(function (d) {
        suggest.textContent = ''
        var items = (d && d.items) || []
        items.slice(0, 4).forEach(function (it) {
          var b = document.createElement('button')
          b.type = 'button'
          b.appendChild(document.createTextNode(it.short || it.display))
          if (it.postcode) {
            var sm = document.createElement('small')
            sm.textContent = 'Индекс ' + it.postcode + (it.level === 'house' ? ' · дом' : ' · улица')
            b.appendChild(sm)
          }
          b.addEventListener('click', function () {
            indexManual = false
            applyGeo(it, Number(it.lat), Number(it.lon), true)
          })
          suggest.appendChild(b)
        })
        suggest.hidden = items.length === 0
      })
    }, 700)
  }
  function loadYandexMaps() {
    var key = String(window.YANDEX_MAPS_KEY || '').trim()
    if (!key) return Promise.reject(new Error('no_key'))
    if (window.ymaps && window.ymaps.ready) {
      return new Promise(function (resolve) { window.ymaps.ready(resolve) })
    }
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script')
      s.src = 'https://api-maps.yandex.ru/2.1/?apikey=' + encodeURIComponent(key) + '&lang=ru_RU'
      s.onload = function () {
        if (window.ymaps && window.ymaps.ready) window.ymaps.ready(resolve)
        else reject(new Error('ymaps'))
      }
      s.onerror = reject
      document.head.appendChild(s)
    })
  }
  function reverseAt(lat, lon) {
    if (marker && window.ymaps) marker.geometry.setCoordinates([lat, lon])
    geo('reverse', { lat: lat, lon: lon }).then(function (d) {
      indexManual = false
      applyGeo(d, lat, lon, true)
    })
  }
  function initMap() {
    if (map || !window.ymaps || !mapCanvas) return
    map = new ymaps.Map(mapCanvas, { center: [55.7558, 37.6173], zoom: 12, controls: ['zoomControl'] })
    marker = new ymaps.Placemark([55.7558, 37.6173], {}, {
      preset: 'islands#yellowDotIcon', draggable: true
    })
    map.geoObjects.add(marker)
    map.events.add('click', function (e) {
      var c = e.get('coords')
      reverseAt(c[0], c[1])
    })
    marker.events.add('dragend', function () {
      var c = marker.geometry.getCoordinates()
      reverseAt(c[0], c[1])
    })
  }
  if (mapToggle && mapWrap) {
    mapToggle.addEventListener('click', function () {
      var show = mapWrap.hidden
      mapWrap.hidden = !show
      mapToggle.setAttribute('aria-expanded', show ? 'true' : 'false')
      mapToggle.textContent = show ? 'Скрыть карту' : 'Выбрать адрес на карте'
      if (show) {
        loadYandexMaps().then(function () {
          initMap()
          if (map) setTimeout(function () { map.container.fitToViewport() }, 100)
        }).catch(function () {
          var hint = mapWrap.querySelector('.hint')
          if (hint) hint.textContent = 'Вставьте ключ Яндекс Карт в js/maps-config.js, чтобы выбрать адрес на карте'
        })
      }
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
    indexManual = false
    setIndexNote('')
    if (suggest) { suggest.hidden = true; suggest.textContent = '' }
    if (mapWrap) mapWrap.hidden = true
    if (yandexLink) yandexLink.hidden = true
    if (mapToggle) {
      mapToggle.setAttribute('aria-expanded', 'false')
      mapToggle.textContent = 'Выбрать адрес на карте'
    }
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
