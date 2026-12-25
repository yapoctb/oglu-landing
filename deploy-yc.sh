#!/usr/bin/env bash
# Заливка статического лендинга в Yandex Object Storage.
# Настройки читаются из .deploy.env (в git не добавлять).
set -euo pipefail
cd "$(dirname "$0")"

[ -f .deploy.env ] || { echo 'Создай landing/.deploy.env из .deploy.env.example'; exit 1; }
set -a; . ./.deploy.env; set +a
: "${YC_BUCKET:?укажи YC_BUCKET в .deploy.env}"

YC="${YC_BIN:-$HOME/yandex-cloud/bin/yc.exe}"
STAGE="$(cygpath -w "${TMPDIR:-/tmp}")/oglu-stage-$$"
mkdir -p "$STAGE"
cp *.html robots.txt sitemap.xml "$STAGE"/
cp -r css js fonts images models data "$STAGE"/

# Всё, кроме HTML: долгий кэш (файлы меняются редко, имена фиксированные).
"$YC" storage s3 cp --recursive --acl public-read --quiet \
  --cache-control 'public, max-age=604800' "$STAGE/" "s3://$YC_BUCKET/"

# HTML без кэша, чтобы обновления подхватывались сразу.
for f in "$STAGE"/*.html; do
  "$YC" storage s3 cp --acl public-read --quiet \
    --content-type 'text/html; charset=utf-8' --cache-control 'no-cache' \
    "$f" "s3://$YC_BUCKET/$(basename "$f")"
done

rm -rf "$STAGE"
echo "Залито в s3://$YC_BUCKET"
