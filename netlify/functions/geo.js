// Прокси к Геокодеру Яндекс Карт (CORS + кэш, адрес и индекс по конкретному дому).
const CORS = {
  'Access-Control-Allow-Origin': 'https://xn--80afqehq1b2bk3c.xn--p1ai',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}
const cache = new Map()

function allowed(origin) {
  return /^https:\/\/(xn--80afqehq1b2bk3c\.xn--p1ai|оглушающий\.рф|www\.)/.test(origin)
    || /^http:\/\/(127\.0\.0\.1:8099|localhost:8099)$/.test(origin)
}
const headersFor = (origin) => ({
  ...CORS,
  'Access-Control-Allow-Origin': origin && allowed(origin) ? origin : 'https://xn--80afqehq1b2bk3c.xn--p1ai',
})
const reply = (body, status = 200, origin = '') => ({
  statusCode: status,
  headers: { ...headersFor(origin), 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(body),
})

function parseGeoObject(obj) {
  const md = obj?.metaDataProperty?.GeocoderMetaData || {}
  const addr = md.Address || {}
  const comps = addr.Components || []
  const kind = (k) => comps.find((c) => c.kind === k)?.name || ''
  const house = kind('house')
  const street = kind('street')
  const city = kind('locality') || kind('province') || ''
  const level = (md.precision === 'exact' || house) ? 'house' : (street ? 'street' : 'city')
  const postcode = level === 'city' ? '' : (addr.postal_code || kind('postal_code'))
  const pos = String(obj?.Point?.pos || '').split(' ')
  return {
    display: md.text || addr.formatted || '',
    short: addr.formatted || [city, street, house].filter(Boolean).join(', '),
    postcode,
    level,
    lon: Number(pos[0]),
    lat: Number(pos[1]),
  }
}

exports.handler = async (event) => {
  const origin = decodeURIComponent(event.headers.origin || '').replace(/\/$/, '')
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: headersFor(origin), body: '' }
  if (event.httpMethod !== 'GET') return reply({ ok: false, error: 'method' }, 405, origin)
  if (origin && !allowed(origin)) return reply({ ok: false, error: 'origin' }, 403, origin)

  const q = new URLSearchParams(event.queryStringParameters || {})
  const key = String(q.get('key') || process.env.YANDEX_MAPS_KEY || '').trim()
  if (!key) return reply({ ok: false, error: 'no_key' }, 400, origin)
  const mode = q.get('mode') === 'reverse' ? 'reverse' : 'search'

  let geocode
  if (mode === 'reverse') {
    const lat = Number(q.get('lat')), lon = Number(q.get('lon'))
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return reply({ ok: false, error: 'coords' }, 400, origin)
    }
    geocode = `${lon},${lat}`
  } else {
    geocode = String(q.get('q') || '').trim().slice(0, 200)
    if (geocode.length < 3) return reply({ ok: false, error: 'query' }, 400, origin)
  }

  const url = `https://geocode-maps.yandex.ru/v1/?apikey=${encodeURIComponent(key)}&format=json` +
    `&geocode=${encodeURIComponent(geocode)}&lang=ru_RU&results=${mode === 'reverse' ? 1 : 5}`
  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < 600000) return reply(hit.data, 200, origin)
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(7000) })
    if (!r.ok) return reply({ ok: false, error: 'upstream', status: r.status }, 502, origin)
    const raw = await r.json()
    const rawItems = raw?.response?.GeoObjectCollection?.featureMember
    if (!rawItems) return reply({ ok: false, error: 'empty' }, 502, origin)
    const items = (Array.isArray(rawItems) ? rawItems : [rawItems]).map((x) => parseGeoObject(x.GeoObject))
    const data = mode === 'reverse' ? { ok: true, ...(items[0] || {}) } : { ok: true, items }
    cache.set(url, { at: Date.now(), data })
    return reply(data, 200, origin)
  } catch {
    return reply({ ok: false, error: 'upstream' }, 502, origin)
  }
}
