# ОГЛУШАЮЩИЙ ВЗРЫВ — статический лендинг

Многостраничная копия витрины `shop-v2` без бэкенда: HTML + CSS + JS, 3D-модели и данные из Google-таблицы.

## Состав

- `/` — главная; `/catalog.html` — каталог (Товары / Детали / Наборы)
- `/product/<rgd5|rg42|vog17|vog25|pfm1s>/` — страницы изделий с 3D и разборкой
- `/contacts.html`, `/privacy.html`, `/consent.html`, `/404.html`
- `css/app.css` — точная копия стилей `shop-v2`; `css/landing-extra.css` — только кнопка разборки в карточке и позиционирование 3D-слоя
- `js/viewer.js` — 3D (один WebGL-рендерер на вкладку, разборка кодом по этапам)
- `js/data.js` — данные из локальной копии + живая Google-таблица
- `js/app.js` — общая логика страниц, тема, меню, вкладки
- `models/` — 39 лёгких GLB + `manifest.json` + `assemblies.json`
- `data/shop.json` — копия `backend/seed_data.json` из `shop-v2` (резерв на случай недоступности таблицы)

## Настройки (два места)

1. `js/app.js` → `SHOP_URL = '/catalog'` — адрес интернет-магазина, куда ведут все кнопки корзины и «В корзину». Если лендинг на отдельном домене, впишите полный URL, например `https://shop.ваш-домен.ru/catalog`.
2. `js/data.js` → `SHEET_ID = '1cSOcgwaR8_8emVFR5KUPA2aOYFTbWprmlNLJzhE7kvo'` — таблица «БД» (первые 6 колонок: Название, Цена, Наличие, Размер, Масса, описание). Google Sheets отдаёт данные через JSONP, CORS не требуется.

Для превью в Telegram замените `https://example.com/images/share.jpg` в `<meta property="og:image">` на свой домен (JS на странице подставляет `location.origin` автоматически, но мессенджеры читают мета без JS). В `sitemap.xml` тоже замените `example.com`.

## Заказы с сайта в Telegram

- Форма «Заказать» (модальное окно) на главной, страницах изделий и в контактах: `js/order.js`.
- Приёмник: **Netlify Function** `netlify/functions/order.js` на `https://oglu-order-api.netlify.app/.netlify/functions/order` (бесплатно, без твоего ПК, доступно из РФ). Лимит: не чаще 1 заказа в 10 сек и не больше 3 в минуту с одного IP; есть honeypot и проверка `Origin`.
- Токен бота хранится в переменной окружения `BOT_TOKEN` проекта Netlify (`oglu-order-api`), не в коде сайта. Заказы уходят в личку `518750170`.
- Для повторной заливки функции: `npx netlify-cli deploy --prod --no-build --dir=netlify/publish --functions=netlify/functions`.
- Cloudflare Worker `worker/` больше не используется (Cloudflare-прокси недоступен из РФ) — оставлен как неактивный запасной вариант.

## Просмотр и публикация

### Заливка в Яндекс Cloud (Object Storage, 0 ₽)

1. В консоли [Yandex Cloud](https://console.yandex.cloud/) создай бакет Object Storage с **публичным доступом** на чтение объектов.
2. В бакете: «Хостинг статического сайта» → включить, индексный файл `index.html`, страница ошибки `404.html`.
3. Сервис-аккаунт с ролью `storage.editor`, скачать JSON-ключ в папку проекта (не в чат).
4. Скопируй `.deploy.env.example` → `.deploy.env`, впиши `YC_BUCKET` и путь к ключу (`YC_SERVICE_ACCOUNT_KEY_FILE`).
5. Заливка: `bash deploy-yc.sh`. Дальше обновления делает та же команда.
6. Свой домен: `CNAME` на `<bucket>.storage.yandexcloud.net` (для поддомена) или `A`-записи по адресам бакета для корня; SSL подключается бесплатно через «Сертификаты» в консоли Яндекса / Yandex Cloud DNS.

Локально: `python -m http.server 8099` из этой папки, затем `http://127.0.0.1:8099/`.

Если просто открыть `index.html` из Проводника (`file://`), стили, шрифты и картинки теперь загружаются — все пути относительные. Но 3D, вкладки и живые данные из таблицы браузер не даёт запускать с `file://` (CORS для ES-модулей и `fetch`), для них нужен локальный сервер или хостинг.

На хостинг: залить содержимое папки целиком в корень домена (Cloudflare Pages, Beget, Спринтхост). Всё работает без сборки и сервера; HTTPS бесплатный.
