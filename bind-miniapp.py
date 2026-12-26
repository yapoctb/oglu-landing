# Привязка Mini App к боту: читает токен из .bot.env и ставит кнопку меню.
# Внимание: скрипт меняет ТОЛЬКО Menu Button (setChatMenuButton).
# Настройка BotFather «Main App» (кнопка Open App в профиле бота) этим вызовом
# не включается и не сбрасывается — она задаётся отдельно в BotFather.
import json
import os
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
env = os.path.join(ROOT, '.bot.env')
token = ''
if os.path.exists(env):
    for line in open(env, encoding='utf-8'):
        if line.startswith('BOT_TOKEN='):
            token = line.split('=', 1)[1].strip()
if not token:
    raise SystemExit('Заполни landing/.bot.env: BOT_TOKEN=... (токен от @BotFather)')

URL = 'https://оглушающий.рф'


def api(method, payload=None):
    data = json.dumps(payload, ensure_ascii=False).encode('utf-8') if payload is not None else None
    headers = {'Content-Type': 'application/json'} if data else {}
    req = urllib.request.Request(f'https://api.telegram.org/bot{token}/{method}', data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


me = api('getMe')
print('Бот:', me['result']['username'])
res = api('setChatMenuButton', {
    'menu_button': {
        'type': 'web_app',
        'text': 'ОГЛУШАЮЩИЙ ВЗРЫВ',
        'web_app': {'url': URL},
    }
})
print('Кнопка Mini App:', res.get('ok'), res.get('description', ''))
print('Текущая кнопка меню:', json.dumps(api('getChatMenuButton'), ensure_ascii=False))
