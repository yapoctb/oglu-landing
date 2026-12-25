# Публикация закреплённого поста с кнопкой Mini App в канале @o83pb18.
# Нужно: /setdomain в @BotFather (оглушающий.рф) и права админа на публикацию.
import json
import os
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
token = ''
for line in open(os.path.join(ROOT, '.bot.env'), encoding='utf-8'):
    if line.startswith('BOT_TOKEN='):
        token = line.split('=', 1)[1].strip()
if not token:
    raise SystemExit('Заполни .bot.env')

# Telegram не разрешает web_app-кнопки в постах каналов (BUTTON_TYPE_INVALID),
# поэтому в канале ставим обычную URL-кнопку на бота с ?startapp.
CHANNEL = '@o83pb18'
URL = 'https://t.me/o83pb18_bot?startapp'


def api(method, payload):
    req = urllib.request.Request(
        f'https://api.telegram.org/bot{token}/{method}',
        data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        print('TELEGRAM ERROR:', e.read().decode('utf-8', errors='replace'))
        raise


msg = api('sendMessage', {
    'chat_id': CHANNEL,
    'text': 'ОГЛУШАЮЩИЙ ВЗРЫВ — разборные 3D-печатные изделия для страйкбола. '
            'Посмотрите модели в 3D, разберите по деталям и выберите изделие.',
    'reply_markup': {'inline_keyboard': [[
        {'text': 'Открыть каталог', 'url': URL},
        {'text': 'Написать нам', 'url': 'https://t.me/o83pb18'},
    ]]},
})
mid = msg['result']['message_id']
try:
    api('pinChatMessage', {'chat_id': CHANNEL, 'message_id': mid})
    print('Пост опубликован и закреплён, message_id:', mid)
except Exception as e:
    print('Пост опубликован, но не закреплён:', e)
