// Приём заказов с сайта → личка в Telegram. Токен хранится в секрете Worker'а.
const CHAT_ID = '518750170'
const CORS = {
  'Access-Control-Allow-Origin': 'https://xn--80afqehq1b2bk3c.xn--p1ai',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' },
})

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405)

    const origin = decodeURIComponent(request.headers.get('Origin') || '').replace(/\/$/, '')
    if (origin && !/^https:\/\/(xn--80afqehq1b2bk3c\.xn--p1ai|оглушающий\.рф|www\.)/.test(origin)
      && !/^http:\/\/(127\.0\.0\.1:8099|localhost:8099)$/.test(origin)) {
      return json({ ok: false, error: 'origin' }, 403)
    }

    let data
    try { data = await request.json() } catch { return json({ ok: false, error: 'json' }, 400) }
    if (data.website) return json({ ok: true }) // ловушка для ботов

    const name = String(data.name || '').trim().slice(0, 80)
    const phone = String(data.phone || '').trim().slice(0, 40)
    const item = String(data.item || '').trim().slice(0, 120)
    const comment = String(data.comment || '').trim().slice(0, 400)
    if (!name || !phone) return json({ ok: false, error: 'fields' }, 400)

    const text = [
      '🖨️ Новая заявка на печать с сайта',
      `Изделие: ${item || 'не указано'}`,
      `Имя: ${name}`,
      `Телефон: ${phone}`,
      comment ? `Комментарий: ${comment}` : '',
      'Время: ' + new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' }),
    ].filter(Boolean).join('\n')

    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: CHAT_ID, text }),
    })
    const res = await r.json()
    return json({ ok: !!res.ok }, res.ok ? 200 : 502)
  },
}
