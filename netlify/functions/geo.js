// Прокси к публичному геокодеру OpenStreetMap Nominatim (CORS + User-Agent + кэш).
const CORS = {
  'Access-Control-Allow-Origin': 'https://xn--80afqehq1b2bk3c.xn--p1ai',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}
const UA = 'OglushayushchiyVzryv/1.0 (order address picker)'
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

function geoLevel(ad = {}) {
  if (ad.house_number) return 'house'
  if (ad.road || ad.pedestrian || ad.square || ad.residential) return 'street'
  return 'city'
}
function shortAddress(ad = {}) {
  const city = ad.city || ad.town || ad.village || ad.hamlet || ad.suburb || ad.county || ad.state || ''
  const road = ad.road || ad.pedestrian || ad.square || ad.residential || ''
  const house = ad.house_number || ''
  return [city, road, house].filter(Boolean).join(', ')
}
function postcodeFor(ad = {}) {
  return geoLevel(ad) === 'city' ? '' : (ad.postcode || '')
}

exports.handler = async (event) => {
  const origin = decodeURIComponent(event.headers.origin || '').replace(/\/$/, '')
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: headersFor(origin), body: '' }
  if (event.httpMethod !== 'GET') return reply({ ok: false, error: 'method' }, 405, origin)
  if (origin && !allowed(origin)) return reply({ ok: false, error: 'origin' }, 403, origin)

  const q = new URLSearchParams(event.queryStringParameters || {})
  const mode = q.get('mode') === 'reverse' ? 'reverse' : 'search'
  let url
  if (mode === 'reverse') {
    const lat = Number(q.get('lat')), lon = Number(q.get('lon'))
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return reply({ ok: false, error: 'coords' }, 400, origin)
    }
    url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1&accept-language=ru`
  } else {
    const text = String(q.get('q') || '').trim().slice(0, 200)
    if (text.length < 3) return reply({ ok: false, error: 'query' }, 400, origin)
    url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(text)}&addressdetails=1&accept-language=ru&limit=5&countrycodes=ru`
  }

  const hit = cache.get(url)
  if (hit && Date.now() - hit.at < 600000) return reply(hit.data, 200, origin)
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    })
    if (!r.ok) return reply({ ok: false, error: 'upstream' }, 502, origin)
    const raw = await r.json()
    const data = mode === 'reverse'
      ? {
        ok: true,
        display: raw.display_name || '',
        short: shortAddress(raw.address),
        postcode: postcodeFor(raw.address),
        level: geoLevel(raw.address),
        lat: raw.lat,
        lon: raw.lon,
      }
      : {
        ok: true,
        items: (Array.isArray(raw) ? raw : []).map((x) => ({
          display: x.display_name || '',
          short: shortAddress(x.address),
          postcode: postcodeFor(x.address),
          level: geoLevel(x.address),
          lat: x.lat,
          lon: x.lon,
        })),
      }
    cache.set(url, { at: Date.now(), data })
    return reply(data, 200, origin)
  } catch {
    return reply({ ok: false, error: 'upstream' }, 502, origin)
  }
}
