// Приём заявок на печать с сайта → личка в Telegram (Netlify Functions).
const CHAT_ID = '518750170'
const CORS = {
  'Access-Control-Allow-Origin': 'https://xn--80afqehq1b2bk3c.xn--p1ai',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

const reply = (body, status = 200) => ({
  statusCode: status,
  headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(body),
})

// Простой лимит на инстансе функции: не чаще 1 заявки в 10 сек и не больше 3 в минуту с одного IP.
const hits = new Map()
function limited(ip) {
  const now = Date.now()
  const times = (hits.get(ip) || []).filter((t) => now - t < 60000)
  if (times.length && now - times[times.length - 1] < 10000) return true
  if (times.length >= 3) return true
  times.push(now)
  hits.set(ip, times)
  if (hits.size > 2000) {
    for (const key of hits.keys()) {
      const fresh = (hits.get(key) || []).filter((t) => now - t < 60000)
      if (!fresh.length) hits.delete(key)
      else hits.set(key, fresh)
    }
  }
  return false
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' }
  if (event.httpMethod !== 'POST') return reply({ ok: false, error: 'method' }, 405)

  const ip = String(event.headers['x-nf-client-connection-ip'] || event.headers['x-forwarded-for'] || event.headers['client-ip'] || 'unknown').split(',')[0].trim()
  if (limited(ip)) return reply({ ok: false, error: 'rate_limited' }, 429)

  const origin = decodeURIComponent(event.headers.origin || '').replace(/\/$/, '')
  if (origin && !/^https:\/\/(xn--80afqehq1b2bk3c\.xn--p1ai|оглушающий\.рф|www\.)/.test(origin)
    && !/^http:\/\/(127\.0\.0\.1:8099|localhost:8099)$/.test(origin)) {
    return reply({ ok: false, error: 'origin' }, 403)
  }

  // Надёжное декодирование UTF-8: Netlify может передать body как base64 или как latin1-строку.
  let raw = event.body || ''
  if (event.isBase64Encoded) raw = Buffer.from(raw, 'base64').toString('utf8')
  let data
  try { data = JSON.parse(raw) } catch { return reply({ ok: false, error: 'json' }, 400) }
  if (raw.includes('\uFFFD') && !event.isBase64Encoded) {
    try {
      const fixed = JSON.parse(Buffer.from(event.body, 'latin1').toString('utf8'))
      if (!JSON.stringify(fixed).includes('\uFFFD')) data = fixed
    } catch {}
  }
  if (data.website) return reply({ ok: true })

  const name = String(data.name || '').trim().slice(0, 80)
  const phone = String(data.phone || '').trim().slice(0, 40)
  const item = String(data.item || '').trim().slice(0, 120)
  const comment = String(data.comment || '').trim().slice(0, 400)
  const items = String(data.items || '').trim().slice(0, 800)
  const postIndex = String(data.index || '').trim().slice(0, 6)
  const address = String(data.address || '').trim().slice(0, 300)
  const delivery = String(data.delivery || '').trim().slice(0, 160)
  if (!name || !phone) return reply({ ok: false, error: 'fields' }, 400)

  const ua = String(event.headers['user-agent'] || '')
  let device
  if (/TelegramWebview|MiniApp|Telegram/i.test(ua)) device = 'Telegram Mini App'
  else {
    const os = /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Android/i.test(ua) ? 'Android'
      : /Windows/i.test(ua) ? 'Windows' : /Mac OS X|Macintosh/i.test(ua) ? 'macOS'
        : /Linux/i.test(ua) ? 'Linux' : 'неизвестно'
    const kind = /iPad|Tablet/i.test(ua) ? 'планшет' : /Mobile|iPhone|Android/i.test(ua) ? 'телефон' : 'компьютер'
    device = `${os} · ${kind}`
  }
  let city = ''
  if (ip && ip !== 'unknown' && !/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) {
    try {
      const g = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?lang=ru`, { signal: AbortSignal.timeout(2500) })
      const geo = await g.json()
      if (geo.success && geo.city) city = [geo.city, geo.region, geo.country].filter(Boolean).join(', ')
    } catch {}
  }

  const text = [
    '🖨️ Новая заявка на печать с сайта',
    items ? `Модели: ${items}` : `Модель: ${item || 'не указано'}`,
    `Имя: ${name}`,
    `Телефон: ${phone}`,
    postIndex ? `Индекс: ${postIndex}` : '',
    address ? `Адрес: ${address}` : '',
    delivery ? `Доставка: ${delivery}` : '',
    comment ? `Комментарий: ${comment}` : '',
    `Устройство: ${device}`,
    `IP: ${ip}${city ? ` (${city})` : ''}`,
    'Время: ' + new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }),
  ].filter(Boolean).join('\n')

  const r = await fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ chat_id: CHAT_ID, text }),
  })
  const res = await r.json()
  return reply({ ok: !!res.ok }, res.ok ? 200 : 502)
}
