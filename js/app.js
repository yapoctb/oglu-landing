// Общая логика статической копии витрины: без бэкенда, данные из копии + Google-таблицы.
import { show } from './viewer.js?v=2'
import { loadShopData, applyProducts } from './data.js'

const SHOP_URL = '/catalog'   // адрес интернет-магазина
document.querySelectorAll('[data-shop]').forEach((a) => { a.href = SHOP_URL })
const og = document.querySelector('meta[property="og:image"]')
if (og) og.content = new URL('../images/share.jpg', import.meta.url).href

// Тема: точная логика из shop-v2.
const system = matchMedia('(prefers-color-scheme: dark)')
let dark = document.documentElement.dataset.theme === 'dark'
function applyTheme(next) {
  dark = next
  if (next) document.documentElement.dataset.theme = 'dark'
  else delete document.documentElement.dataset.theme
  const btn = document.querySelector('.theme-toggle')
  if (btn) btn.textContent = dark ? '☀' : '☾'
}
applyTheme(dark)
document.querySelector('.theme-toggle')?.addEventListener('click', () => {
  const next = !dark
  const change = () => { applyTheme(next); localStorage.setItem('site-theme', next ? 'dark' : 'light') }
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(change)
  else change()
})
system.addEventListener('change', (e) => { if (!localStorage.getItem('site-theme')) applyTheme(e.matches) })

// Мобильное меню (как в Header.svelte).
const menuBtn = document.querySelector('.menu-toggle')
const menu = document.getElementById('menu')
menuBtn?.addEventListener('click', () => {
  const open = menu.hidden
  menu.hidden = !open
  menuBtn.setAttribute('aria-expanded', String(open))
  menuBtn.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню')
  menuBtn.textContent = open ? '✕' : '☰'
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu && !menu.hidden) {
    menu.hidden = true
    menuBtn?.setAttribute('aria-expanded', 'false')
    menuBtn?.setAttribute('aria-label', 'Открыть меню')
    if (menuBtn) menuBtn.textContent = '☰'
  }
})

// --- 3D ---------------------------------------------------------------------
const views = new Map()
const label = (on) => (on ? 'Собрать' : 'Разобрать')
const PREVIEWS = new URL('../images/previews/', import.meta.url).href
const IMAGES = { 'ргд-5': 'rgd5', 'рг-42': 'rg42', 'вог-17': 'vog17', 'вог-25': 'vog25', 'пфм-1с': 'pfm1s' }

function specOf(stage) {
  if (stage.dataset.detail) return { kind: 'detail', id: stage.dataset.detail, color: stage.dataset.color }
  if (stage.dataset.kit) return { kind: 'kit', ids: stage.dataset.kit.split(',') }
  return stage.dataset.id
}

function startModel(stage) {
  if (views.has(stage)) return
  const canvas = stage.querySelector('canvas')
  if (!canvas) return
  const spec = specOf(stage)
  if (!spec) return
  let hovered = false
  const ctrl = show(canvas, spec, {
    hero: stage.hasAttribute('data-hero'),
    wide: stage.hasAttribute('data-wide'),
    onstate: (state) => {
      stage.dataset.status = state
      if (state === 'ready') stage.setAttribute('data-ready', '')
      else stage.removeAttribute('data-ready')
    },
  })
  if (!ctrl) { stage.dataset.status = 'failed'; return }
  views.set(stage, ctrl)
  const zone = stage.dataset.hover && stage.closest(stage.dataset.hover)
  function syncHover() {
    const btn = stage.closest('.product-card')?.querySelector('.card-explode')
    if (btn) { btn.textContent = label(hovered); btn.setAttribute('aria-pressed', String(hovered)) }
  }
  if (zone) {
    zone.addEventListener('pointerenter', () => { hovered = true; ctrl.setExploded(true); syncHover() })
    zone.addEventListener('pointerleave', () => { hovered = false; ctrl.setExploded(false); syncHover() })
  }
}

const pending = new Set()
function observe(stage) {
  pending.add(stage)
  flush()
}
function flush() {
  for (const s of [...pending]) {
    const r = s.getBoundingClientRect()
    if (r.bottom > -300 && r.top < innerHeight + 300) {
      pending.delete(s)
      startModel(s)
    }
  }
}
addEventListener('scroll', flush, { passive: true })
addEventListener('resize', flush)
document.querySelectorAll('.model-stage').forEach(observe)

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-explode], [data-reset]')
  if (btn) {
    const stage = btn.dataset.target ? document.getElementById(btn.dataset.target)
      : btn.closest('.product-card')?.querySelector('.model-stage')
    if (!stage) return
    if (!views.has(stage)) startModel(stage)
    const ctrl = views.get(stage)
    if (!ctrl) return
    if (btn.hasAttribute('data-reset')) ctrl.reset()
    else {
      const on = ctrl.toggle()
      btn.setAttribute('aria-pressed', String(on))
      btn.textContent = label(on)
    }
    return
  }
  const more = e.target.closest('[data-more]')
  if (more) {
    const box = more.closest('.product-card')?.querySelector('.card-more')
    if (!box) return
    const open = box.hidden
    box.hidden = !open
    more.setAttribute('aria-expanded', String(open))
    more.textContent = open ? 'Скрыть' : 'Подробнее'
    return
  }
  const tab = e.target.closest('[data-tab]')
  if (tab) {
    const key = tab.dataset.tab
    document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b === tab)))
    document.querySelectorAll('.tab-panel').forEach((p) => { p.hidden = p.dataset.panel !== key })
    const count = document.querySelector('[data-tab-count]')
    if (count && window.__shopData) {
      const n = key === 'products' ? Object.keys(window.__shopData.products || {}).length : (window.__shopData[key]?.length || 0)
      const forms = { products: ['товар', 'товара', 'товаров'], details: ['деталь', 'детали', 'деталей'], sets: ['набор', 'набора', 'наборов'] }[key]
      const tens = n % 100, units = n % 10
      const form = units === 1 && tens !== 11 ? forms[0] : (units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? forms[1] : forms[2])
      count.textContent = `${n} ${form}`
    }
    if (key === 'details' && !document.querySelector('[data-panel="details"] .product-card')) renderDetails()
    if (key === 'sets' && !document.querySelector('[data-panel="sets"] .product-card')) renderSets()
    flush()
  }
})

// Карточки вкладок «Детали» и «Наборы» — те же классы, что в Catalog.svelte.
const money = (v) => `${Number(v).toLocaleString('ru-RU')} ₽`
function cardShell(id, title, price, fields, specAttrs, preview, link, addRound) {
  return `<article class="product-card" style="--letters:${title.length}">
    <div class="card-view">
      <div class="model-stage" ${specAttrs} data-hover=".product-card">
        ${preview ? `<img class="model" src="${preview}" alt="" loading="lazy">` : ''}
        <canvas class="model model-drag model-wait" aria-hidden="true"></canvas>
      </div>
    </div>
    ${addRound ? `<button class="detail-add" type="button" data-add="${id}" data-add-name="${title}" aria-label="Добавить ${title} в корзину">+</button>` : ''}
    <h3 class="card-title">${link ? `<a href="${link}">${title}</a>` : title}</h3>
    <div class="card-more" hidden>${fields.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</div>
    <div class="card-bottom">
      <div class="card-price">${price}</div>
      <button class="btn quiet" type="button" data-more aria-expanded="false" aria-label="Подробнее: ${title}">Подробнее</button>
      ${addRound ? '' : `<button class="btn primary" type="button" data-add="${id}" data-add-name="${title}">В корзину</button>`}
    </div>
  </article>`
}

function renderDetails() {
  const list = window.__shopData?.details || []
  const panel = document.querySelector('[data-panel="details"] .product-grid')
  if (!panel) return
  panel.innerHTML = list.map((d) => {
    const title = d.name.toUpperCase()
    const size = d.size || (d.size_x && `${d.size_x} × ${d.size_y} × ${d.size_z}`)
    const fields = [
      ['Наличие', d.stock != null && Number.isFinite(Number(d.stock)) ? `${Math.round(Number(d.stock))} шт` : 'Печатаем под заказ'],
      ['Размер', size && `${size} мм`],
      ['Масса', d.petg_mass_g && `${d.petg_mass_g} г`],
    ].filter(([, v]) => v)
    return cardShell(d.id, title, d.price_rub > 0 ? money(d.price_rub) : 'Нет цены', fields,
      d.id ? `data-detail="${d.id}" data-color="${d.color || '#9aa3a8'}"` : '', d.id ? `${PREVIEWS}${d.id}.webp` : '',
      d.id ? `detail/${encodeURIComponent(d.id)}/` : '', true)
  }).join('')
  panel.querySelectorAll('.model-stage').forEach(observe)
}

function renderSets() {
  const list = window.__shopData?.sets || []
  const panel = document.querySelector('[data-panel="sets"] .product-grid')
  if (!panel) return
  panel.innerHTML = list.map((s) => {
    const title = s.name.toUpperCase()
    const ids = (s.good_ids || []).filter((id) => id in IMAGES)
    return cardShell(s.id, title, s.price > 0 ? money(s.price) : 'Цена уточняется', [['Состав', ids.join(', ')], ['Наличие', 'Собираем под заказ']],
      `data-kit="${ids.join(',')}"`, '')
  }).join('')
  panel.querySelectorAll('.model-stage').forEach(observe)
}

// Hero: переключение изделия (только на главной).
const heroStage = document.getElementById('hero-stage')
if (heroStage) {
  document.querySelectorAll('[data-select]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-select]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)))
      const id = btn.dataset.select
      const img = heroStage.querySelector('img.model')
      if (img) img.src = `${PREVIEWS}${IMAGES[id]}.webp`
      views.set(heroStage, show(heroStage.querySelector('canvas'), id, {
        hero: true,
        onstate: (s) => { heroStage.dataset.status = s },
      }))
    })
  })
}

const PART_NAMES = {
  body: 'Корпус', grably: 'Грабли', bolt: 'Затвор',
  'guide-tube': 'Направляющая трубка', adapter: 'Переходник',
  'safety-pin': 'Чека с кольцом', ring: 'Клипса', clip: 'Клипса',
  lever: 'Спусковой рычаг', 'striker-tube': 'Трубка ударного механизма',
  striker: 'Ударник',
  'ргд-5:body': 'Тело РГД-5', 'рг-42:body': 'Тело РГ-42',
  'вог-17:body': 'Тело ВОГ-17', 'вог-25:body': 'Тело ВОГ-25',
  'вог-17:lever': 'Скоба ВОГ-17 (рычаг)',
  'пфм-1с:striker-tube': 'ТУМ ПФМ-1с',
  'пфм-1с:ring': 'Рама чеки ПФМ-1с',
}
const DETAIL_IDS = {
  'ргд-5:body': '46a08b97b2cc913a', 'рг-42:body': '59782a552b5e68e5',
  'вог-17:body': '409f367e772e50df', 'вог-25:body': 'a3b9f9c19f1e7874',
  'пфм-1с:grably': 'e78e7cc6c0bea29f',
  bolt: '08982dc9607c602e', 'guide-tube': 'f847702ae169bf43',
  adapter: 'a19ce1329f429fd6', 'safety-pin': '659fb5c33fa42c64',
  'ргд-5:lever': '0a2ddd281a0dc2b8', 'рг-42:lever': 'fa0c3483807778d8',
  'вог-25:lever': '8ff3491680a846be',
  'вог-17:lever': '8c23626ff65dd100',
  'striker-tube': 'ac080815b0946d70',
  'пфм-1с:striker-tube': '1a55c034e1e7ab6f',
  'пфм-1с:ring': 'b46e1fd0ac971727',
  striker: '66051020148c2aa8',
}
async function renderComposition() {
  const root = document.querySelector('[data-composition]')
  if (!root) return
  const key = document.querySelector('.product-layout')?.dataset.product?.toLowerCase()
  const list = root.querySelector('[data-composition-list]')
  const count = root.querySelector('[data-composition-count]')
  if (!key || !list) return
  try {
    const brand = document.querySelector('.brand')
    const d = await (await fetch(new URL('data/shop.json', brand ? brand.href : location.href), { cache: 'no-store' })).json()
    const parts = (d.parts?.[key] || []).filter((p) => DETAIL_IDS[key + ':' + p.part_key] || DETAIL_IDS[p.part_key])
    count.textContent = `${parts.length} деталей`
    list.innerHTML = parts.map((p, i) => {
      const tag = DETAIL_IDS[key + ':' + p.part_key] || DETAIL_IDS[p.part_key] || ''
      const name = PART_NAMES[key + ':' + p.part_key] || PART_NAMES[p.part_key] || p.part_key
      const color = /^#[0-9A-Fa-f]{6}$/.test(p.color_hex || '') ? p.color_hex : '#9aa3a8'
      const stage = tag
        ? `<span class="composition-stage model-stage" data-detail="${tag}" data-color="${color}">` +
          `<canvas class="model composition-model model-drag model-wait" aria-hidden="true"></canvas>` +
          `<button class="composition-add" type="button" data-add="${tag}" data-add-name="${name}" aria-label="Добавить ${name} в корзину">+</button></span>`
        : '<span class="composition-stage composition-empty"></span>'
      const body = `${stage}<strong>${name}</strong>` +
        (tag ? `<a class="composition-open" href="../../detail/${tag}/" aria-label="Открыть ${name}"></a>` : '')
      return `<article class="composition-item">${body}</article>`
    }).join('')
    list.querySelectorAll('.model-stage').forEach(observe)
  } catch { count.textContent = '' }
}

const PRODUCT_NAMES = {
  'ргд-5': 'РГД-5', 'рг-42': 'РГ-42', 'вог-17': 'ВОГ-17',
  'вог-25': 'ВОГ-25', 'пфм-1с': 'ПФМ-1С',
}
const PRODUCT_SLUGS = {
  'ргд-5': 'rgd5', 'рг-42': 'rg42', 'вог-17': 'vog17',
  'вог-25': 'vog25', 'пфм-1с': 'pfm1s',
}
async function renderUsedIn() {
  const root = document.querySelector('[data-used-in]')
  if (!root) return
  const id = document.querySelector('.product-layout')?.dataset.detailPage?.toLowerCase()
  const list = root.querySelector('[data-used-in-list]')
  const count = root.querySelector('[data-used-in-count]')
  if (!id || !list) return
  try {
    const brand = document.querySelector('.brand')
    const d = await (await fetch(new URL('data/shop.json', brand ? brand.href : location.href), { cache: 'no-store' })).json()
    const keys = Object.keys(d.parts || {}).filter((key) =>
      (d.parts[key] || []).some((p) =>
        (DETAIL_IDS[key + ':' + p.part_key] || DETAIL_IDS[p.part_key] || '').toLowerCase() === id))
    const n = keys.length
    count.textContent = n
      ? `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'изделие' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'изделия' : 'изделий'}`
      : 'Не входит в изделия'
    list.innerHTML = keys.map((key) => {
      const name = PRODUCT_NAMES[key] || key
      const slug = PRODUCT_SLUGS[key] || ''
      return `<article class="composition-item">` +
        `<span class="composition-stage model-stage" data-id="${key}" data-wide>` +
        `<canvas class="model composition-model model-drag model-wait" aria-hidden="true"></canvas>` +
        `<button class="composition-add" type="button" data-add="${key}" data-add-name="${name}" aria-label="Добавить ${name} в корзину">+</button></span>` +
        `<strong>${name}</strong>` +
        (slug ? `<a class="composition-open" href="../../product/${slug}/" aria-label="Открыть ${name}"></a>` : '') +
        `</article>`
    }).join('')
    list.querySelectorAll('.model-stage').forEach(observe)
  } catch { count.textContent = '' }
}

// Данные из копии + живой Google-таблицы «БД».
loadShopData().then(({ products, details, sets, source }) => {
  window.__shopData = { products, details, sets }
  applyProducts(products)
  window.__shopSource = source
  window.dispatchEvent(new CustomEvent('shop:ready', { detail: { products } }))
  const active = document.querySelector('[data-tab][aria-pressed="true"]')?.dataset.tab
  if (active === 'details') renderDetails()
  if (active === 'sets') renderSets()
  renderComposition()
  renderUsedIn()
})
