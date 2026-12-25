# Публикация красивого закреплённого поста с обложкой в канале @o83pb18.
import json
import os
import urllib.request
import uuid

ROOT = os.path.dirname(os.path.abspath(__file__))
token = ''
for line in open(os.path.join(ROOT, '.bot.env'), encoding='utf-8'):
    if line.startswith('BOT_TOKEN='):
        token = line.split('=', 1)[1].strip()
if not token:
    raise SystemExit('Заполни .bot.env')

CHANNEL = '@o83pb18'
API = f'https://api.telegram.org/bot{token}/'


def api(method, payload=None):
    req = urllib.request.Request(
        API + method,
        data=json.dumps(payload, ensure_ascii=False).encode('utf-8') if payload else None,
        headers={'Content-Type': 'application/json'} if payload else {},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        print('TELEGRAM ERROR:', e.read().decode('utf-8', errors='replace'))
        raise


def send_photo(photo_path, caption, markup):
    boundary = '----' + uuid.uuid4().hex
    parts = []
    fields = {
        'chat_id': CHANNEL,
        'caption': caption,
        'parse_mode': 'HTML',
        'reply_markup': json.dumps(markup, ensure_ascii=False),
    }
    for k, v in fields.items():
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode('utf-8'))
    with open(photo_path, 'rb') as f:
        data = f.read()
    parts.append(
        (f'--{boundary}\r\nContent-Disposition: form-data; name="photo"; filename="share.jpg"\r\n'
         'Content-Type: image/jpeg\r\n\r\n').encode('utf-8') + data + b'\r\n'
    )
    parts.append(f'--{boundary}--\r\n'.encode('utf-8'))
    body = b''.join(parts)
    req = urllib.request.Request(
        API + 'sendPhoto', data=body,
        headers={'Content-Type': f'multipart/form-data; boundary={boundary}'},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


# Убираем старый закреплённый пост
chat = api('getChat', {'chat_id': CHANNEL})['result']
old = (chat.get('pinned_message') or {}).get('message_id')
if old:
    api('unpinChatMessage', {'chat_id': CHANNEL, 'message_id': old})
    api('deleteMessage', {'chat_id': CHANNEL, 'message_id': old})
    print('Удалён старый пост:', old)

caption = (
    '<b>ОГЛУШАЮЩИЙ ВЗРЫВ</b> 💥\n'
    'Разборные 3D-печатные изделия для страйкбола.\n\n'
    '• РГД-5 — 305 ₽\n'
    '• РГ-42 — 405 ₽\n'
    '• ВОГ-17 — 250 ₽\n'
    '• ВОГ-25 — 290 ₽\n'
    '• ПФМ-1с — 375 ₽\n\n'
    'Покрутите модель в 3D, разберите по деталям и оформите заказ без регистрации 👇'
)
markup = {'inline_keyboard': [
    [
        {'text': 'Открыть каталог', 'url': 'https://t.me/o83pb18_bot?startapp'},
        {'text': 'Сайт', 'url': 'https://оглушающий.рф'},
    ],
    [
        {'text': 'Написать нам', 'url': 'https://t.me/o83pb18'},
    ],
]}

res = send_photo(os.path.join(ROOT, 'images', 'share.jpg'), caption, markup)
mid = res['result']['message_id']
api('pinChatMessage', {'chat_id': CHANNEL, 'message_id': mid})
print('Опубликован и закреплён пост с обложкой, message_id:', mid)
