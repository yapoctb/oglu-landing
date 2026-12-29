// Общая логика статической копии витрины: без бэкенда, данные из копии + Google-таблицы.
import { show } from './viewer.js'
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
function cardShell(id, title, price, fields, specAttrs, preview) {
  return `<article class="product-card" style="--letters:${title.length}">
    <div class="card-view">
      <div class="model-stage" ${specAttrs} data-hover=".product-card">
        ${preview ? `<img class="model" src="${preview}" alt="" loading="lazy">` : ''}
        <canvas class="model model-drag model-wait" aria-hidden="true"></canvas>
      </div>
    </div>
    <h3 class="card-title">${title}</h3>
    <div class="card-more" hidden>${fields.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</div>
    <div class="card-bottom">
      <div class="card-price">${price}</div>
      <button class="btn quiet" type="button" data-more aria-expanded="false" aria-label="Подробнее: ${title}">Подробнее</button>
      <button class="btn primary" type="button" data-add="${id}" data-add-name="${title}">В корзину</button>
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
      d.id ? `data-detail="${d.id}" data-color="${d.color || '#9aa3a8'}"` : '', d.id ? `${PREVIEWS}${d.id}.webp` : '')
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
    return cardShell(s.id, title, 'Цена уточняется', [['Состав', ids.join(', ')], ['Наличие', 'Собираем под заказ']],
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

// Данные из копии + живой Google-таблицы «БД».
loadShopData().then(({ products, details, sets, source }) => {
  window.__shopData = { products, details, sets }
  applyProducts(products)
  window.__shopSource = source
  window.dispatchEvent(new CustomEvent('shop:ready', { detail: { products } }))
  const active = document.querySelector('[data-tab][aria-pressed="true"]')?.dataset.tab
  if (active === 'details') renderDetails()
  if (active === 'sets') renderSets()
})
