// Заявка на печать лендинга: хранится в sessionStorage (переживает переходы и перезагрузку в этой вкладке).
(function () {
  var KEY = 'oglu-cart'
  var products = {}
  var details = {}
  var sets = {}
  var local = null

  function base() {
    var brand = document.querySelector('.brand')
    return brand ? brand.href : location.origin + '/'
  }
  function loadLocal() {
    if (local) return local
    try {
      var s = fetch(new URL('data/shop.json', base()), { cache: 'no-store' })
      return local = s
    } catch (e) { return null }
  }
  function loadProducts(cb) {
    if (Object.keys(products).length) return cb(products)
    loadLocal().then(function (r) { return r && r.json() }).then(function (d) {
      if (d) {
        (d.products || []).forEach(function (p) { products[p.id.toLowerCase()] = p })
        ;(d.details || []).forEach(function (p) { details[p.id.toLowerCase()] = p })
        ;(d.sets || []).forEach(function (p) { sets[p.id.toLowerCase()] = p })
      }
      cb(products)
    }).catch(function () { cb(products) })
  }
  function syncDetails() {
    if (window.__shopData && window.__shopData.details) {
      ;(window.__shopData.details || []).forEach(function (p) { details[p.id.toLowerCase()] = p })
    }
    if (window.__shopData && window.__shopData.sets) {
      ;(window.__shopData.sets || []).forEach(function (p) { sets[p.id.toLowerCase()] = p })
    }
  }
  window.addEventListener('shop:ready', function (e) {
    products = e.detail.products || products
    syncDetails()
    render()
  })

  function read() {
    try {
      var o = JSON.parse(sessionStorage.getItem(KEY) || '{}')
      var out = {}
      Object.keys(o).forEach(function (k) {
        var q = Math.floor(Number(o[k]))
        if (q > 0 && q <= 99) out[k.toLowerCase()] = q
      })
      return out
    } catch (e) { return {} }
  }
  function write(obj) {
    sessionStorage.setItem(KEY, JSON.stringify(obj))
    window.dispatchEvent(new Event('cart:change'))
    render()
  }
  function find(id) {
    syncDetails()
    var k = String(id || '').toLowerCase()
    return products[k] || details[k] || sets[k] || null
  }
  function title(id) {
    var p = find(id)
    return p ? p.name.toUpperCase() : id.toUpperCase()
  }
  function unit(id) {
    var p = find(id)
    return p ? Number(p.price != null ? p.price : p.price_rub) || 0 : 0
  }
  function image(id) {
    var p = products[id.toLowerCase()]
    var map = { 'ргд-5': 'rgd5', 'рг-42': 'rg42', 'вог-17': 'vog17', 'вог-25': 'vog25', 'пфм-1с': 'pfm1s' }
    return p && map[id.toLowerCase()] ? 'images/previews/' + map[id.toLowerCase()] + '.webp' : ''
  }
  function money(v) { return Number(v).toLocaleString('ru-RU') + ' ₽' }
  function items() {
    return Object.keys(read()).map(function (id) {
      var qty = read()[id]
      return { id: id, name: title(id), price: unit(id), qty: qty, sum: unit(id) * qty, image: image(id) }
    })
  }
  function count() { return items().reduce(function (s, x) { return s + x.qty }, 0) }
  function total() { return items().reduce(function (s, x) { return s + x.sum }, 0) }
  function linesText() {
    return items().map(function (x) { return x.name + ' ×' + x.qty + ' (' + money(x.sum) + ')' }).join(', ')
  }

  function toast(text) {
    var el = document.querySelector('.toast')
    if (!el) {
      el = document.createElement('div')
      el.className = 'toast'
      document.body.appendChild(el)
    }
    el.textContent = text
    el.classList.add('show')
    clearTimeout(toast.timer)
    toast.timer = setTimeout(function () { el.classList.remove('show') }, 2000)
  }

  function add(id, qty, label) {
    id = String(id || '').toLowerCase()
    if (!id) return
    var cart = read()
    cart[id] = Math.min(99, (cart[id] || 0) + (Number(qty) || 1))
    write(cart)
    toast((label || title(id)) + ' в заявке')
  }
  function set(id, qty) {
    var cart = read()
    qty = Math.floor(Number(qty))
    if (qty > 0) cart[id.toLowerCase()] = Math.min(99, qty)
    else delete cart[id.toLowerCase()]
    write(cart)
  }
  function remove(id) {
    var cart = read()
    delete cart[id.toLowerCase()]
    write(cart)
  }
  function clear() { write({}) }

  function renderBadge() {
    var n = count()
    document.querySelectorAll('.cart-badge').forEach(function (b) { b.textContent = n })
    document.querySelectorAll('.cart-link').forEach(function (a) { a.setAttribute('aria-label', 'Заявка, позиций: ' + n) })
    document.querySelectorAll('[data-cart-count]').forEach(function (p) {
      p.textContent = n ? n + (n === 1 ? ' модель' : (n < 5 ? ' модели' : ' моделей')) : ''
    })
  }
  function renderCartPage() {
    var list = document.getElementById('cart-list')
    if (!list) return
    var rows = items()
    document.getElementById('cart-empty').hidden = rows.length > 0
    document.getElementById('cart-body').hidden = rows.length === 0
    document.getElementById('cart-total').textContent = money(total())
    list.innerHTML = rows.map(function (x) {
      return '<li>' +
        (x.image ? '<img class="cart-thumb" src="' + x.image + '" alt="">' : '<div class="cart-thumb">' + x.name.slice(0, 2) + '</div>') +
        '<div class="cart-name">' + x.name + '<small>' + money(x.price) + ' за печать</small></div>' +
        '<div class="cart-qty"><button type="button" data-qty="-1" data-id="' + x.id + '" aria-label="Уменьшить">−</button>' +
        '<input type="number" min="1" max="99" value="' + x.qty + '" data-qty-input="' + x.id + '" aria-label="Количество">' +
        '<button type="button" data-qty="1" data-id="' + x.id + '" aria-label="Увеличить">+</button></div>' +
        '<div class="cart-line-sum">' + money(x.sum) + '</div>' +
        '<button class="cart-remove" type="button" data-remove="' + x.id + '">Удалить</button>' +
        '</li>'
    }).join('')
  }
  function render() { renderBadge(); renderCartPage() }

  document.addEventListener('click', function (e) {
    var addBtn = e.target.closest('[data-add], [data-add-buy]')
    if (addBtn) {
      e.preventDefault()
      add(addBtn.dataset.add || addBtn.dataset.addBuy, 1, addBtn.dataset.addName)
      if (addBtn.hasAttribute('data-add-buy')) {
        var cartUrl = new URL('cart.html', base()).href
        location.href = cartUrl
      }
      return
    }
    var qtyBtn = e.target.closest('[data-qty]')
    if (qtyBtn) { set(qtyBtn.dataset.id, (read()[qtyBtn.dataset.id] || 0) + Number(qtyBtn.dataset.qty)); return }
    var rem = e.target.closest('[data-remove]')
    if (rem) { remove(rem.dataset.remove); return }
    if (e.target.closest('[data-cart-clear]')) clear()
  })
  document.addEventListener('change', function (e) {
    if (e.target.matches('[data-qty-input]')) set(e.target.dataset.qtyInput, e.target.value)
  })
  window.addEventListener('storage', function (e) { if (e.key === KEY) render() })

  window.OgluCart = {
    items: items, count: count, total: total, linesText: linesText,
    add: add, set: set, remove: remove, clear: clear, money: money,
  }
  loadProducts(render)
  render()
})()
