// Данные: локальная копия из shop-v2 + живая таблица «БД» в Google Sheets.
// Google Sheets отдаёт JSON только через JSONP (без CORS), поэтому подключаем скриптом.
// Пока цены всех гранат и мин заданы локально в data/shop.json (400 ₽).
// Чтобы снова брать цены из Google-таблицы, поставьте false.
const LOCAL_ONLY_PRICES = true

const SHEET_ID = '1cSOcgwaR8_8emVFR5KUPA2aOYFTbWprmlNLJzhE7kvo'
const SHEET_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=responseHandler:__ogluSheet;out:json`

function sheetJsonp(timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    let done = false
    const cb = '__ogluSheet'
    const script = document.createElement('script')
    const timer = setTimeout(() => finish(new Error('таймаут таблицы')), timeoutMs)
    function finish(error, data) {
      if (done) return
      done = true
      clearTimeout(timer)
      delete window[cb]
      script.remove()
      if (error) reject(error)
      else resolve(data)
    }
    window[cb] = (response) => {
      if (response?.status !== 'ok') return finish(new Error('статус таблицы: ' + response?.status))
      finish(null, response.table)
    }
    script.onerror = () => finish(new Error('таблица недоступна'))
    script.src = SHEET_URL
    document.head.appendChild(script)
  })
}

function cellValue(cell) {
  if (!cell) return ''
  return cell.f != null ? String(cell.f) : (cell.v != null ? String(cell.v) : '')
}

const num = (s) => {
  const n = Number(String(s).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

// Первые 6 столбцов: название, цена, наличие, размер, масса, описание.
function rowsFromTable(table) {
  const labels = (table.cols || []).slice(0, 6).map((c) => (c.label || '').toLowerCase())
  const nameIdx = labels.findIndex((l) => l.includes('название'))
  if (nameIdx < 0) return []
  const get = (row, hint) => {
    const idx = labels.findIndex((l) => l.includes(hint))
    return idx < 0 ? '' : cellValue(row.c?.[idx]).trim()
  }
  const rows = []
  for (const row of table.rows || []) {
    const name = cellValue(row.c?.[nameIdx]).trim()
    if (!name) continue
    rows.push({
      name,
      key: name.toLowerCase(),
      price: get(row, 'цена'),
      stock: get(row, 'наличие'),
      size: get(row, 'габарит'),
      mass: get(row, 'масса'),
      description: get(row, 'описан'),
    })
  }
  return rows
}

export async function loadShopData() {
  const base = await (await fetch(new URL('../data/shop.json', import.meta.url))).json()
  const products = Object.fromEntries((base.products || []).map((p) => [p.id.toLowerCase(), { ...p }]))
  const details = (base.details || []).map((d) => ({ ...d }))
  const sets = (base.sets || []).map((s) => ({ ...s }))
  let source = 'local'
  try {
    const rows = rowsFromTable(await sheetJsonp())
    for (const row of rows) {
      const p = products[row.key]
      if (p) {
        // Пустые ячейки и «Пока пусто» не затирают скопированные данные.
        const price = num(row.price)
        if (price != null && !LOCAL_ONLY_PRICES) p.price = price
        const stock = num(row.stock)
        if (stock != null) p.stock = Math.round(stock)
        if (row.size && row.size.toLowerCase() !== 'пока пусто') p.size = row.size
        const mass = num(row.mass)
        if (mass != null) p.petg_mass_g = mass
        if (row.description && row.description.toLowerCase() !== 'пока пусто') p.description = row.description
        continue
      }
      const detail = details.find((d) => d.name.toLowerCase() === row.key)
      if (detail || /печатаем/i.test(row.stock)) {
        const price = num(row.price)
        if (price != null) (detail || {}).price_rub = price
        if (row.size) (detail || {}).size = row.size
        const mass = num(row.mass)
        if (mass != null) (detail || {}).petg_mass_g = mass
        const stock = num(row.stock)
        if (stock != null) (detail || {}).stock = Math.round(stock)
        if (!detail) {
          details.push({ id: '', name: row.name, price_rub: price ?? 0, size: row.size,
            petg_mass_g: mass ?? 0, stock: stock != null ? Math.round(stock) : 20 })
        }
        continue
      }
      const set = sets.find((s) => s.name.toLowerCase() === row.key)
      if (set || /собираем/i.test(row.stock)) {
        const target = set || { id: '', name: row.name, good_ids: [] }
        const ids = row.description.split(',').map((x) => x.trim().toLowerCase()).filter((x) => x in products)
        if (ids.length) target.good_ids = ids
        if (!set) sets.push(target)
      }
    }
    source = 'sheet'
  } catch (e) {
    console.warn('Данные: Google-таблица недоступна, использована копия:', e.message)
  }
  return { products, details, sets, source }
}

const money = (value) => `${Number(value).toLocaleString('ru-RU')} ₽`

const SAFE_DESC = {
  'ргд-5': 'Макет акустической гранаты: печатаем под заказ из PETG. Разборный, многие детали подходят к другим моделям.',
  'рг-42': 'Макет акустической гранаты: печатаем под заказ из PETG. Разборный, многие детали подходят к другим моделям.',
  'вог-17': 'Макет акустической гранаты: печатаем под заказ из PETG. Разборный, многие детали подходят к другим моделям.',
  'вог-25': 'Макет акустической гранаты: печатаем под заказ из PETG. Разборный, многие детали подходят к другим моделям.',
  'пфм-1с': 'Макет акустической мины нажимного действия: печатаем под заказ из PETG. Разборный, работает на пистонах, многие детали подходят к другим моделям.',
}
export function applyProducts(products) {
  for (const scope of document.querySelectorAll('[data-product]')) {
    const p = products[scope.dataset.product.toLowerCase()]
    if (!p) continue
    const fields = (name) => scope.querySelectorAll(`[data-field="${name}"]`)
    const write = (name, text) => { fields(name).forEach((el) => { el.textContent = text }) }
    write('price', p.price > 0 ? money(p.price) : 'Нет цены')
    const stock = Number(p.stock)
    write('stock', 'печатаем под заказ')
    write('stock-badge', 'Печатаем под заказ')
    write('size', p.size ? `${p.size} мм` : '')
    write('mass', p.petg_mass_g != null ? `${p.petg_mass_g} г` : '')
    const sheetDesc = p.description && p.description.toLowerCase() !== 'пока пусто' ? p.description : ''
    const desc = SAFE_DESC[p.id.toLowerCase()] || (sheetDesc && !/печатаем под заказ/i.test(sheetDesc) ? 'Печатаем под заказ из PETG. ' + sheetDesc : sheetDesc)
    write('description', desc)
    fields('description').forEach((el) => { if (!el.textContent) el.remove() })
    fields('size').forEach((el) => { if (!el.textContent) el.closest('div')?.remove() })
    fields('mass').forEach((el) => { if (!el.textContent) el.closest('div')?.remove() })
    const buy = scope.querySelector('[data-buy]')
    if (buy) { buy.disabled = !(p.price > 0); buy.textContent = 'Добавить в заявку' }
  }
}
