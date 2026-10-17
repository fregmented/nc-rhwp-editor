#!/bin/sh
set -eu
cd /var/www/html
if [ "${P1_SUBDIR:-0}" = 1 ]; then
  # 공식 Docker 이미지의 추가 config가 config.php의 동일 키보다 우선한다.
  printf '%s\n' '<?php' '$CONFIG = ["htaccess.RewriteBase" => "/nextcloud"];' > config/apache-pretty-urls.config.php
  php occ config:system:set overwritewebroot --value=/nextcloud
  php occ config:system:set htaccess.RewriteBase --value=/nextcloud
  php occ maintenance:update:htaccess
fi
test -f /p0-app/templates/studio.php
test -f /p0-app/js/poc.js
mkdir -p custom_apps/rhwp
cp -R /p0-app/appinfo /p0-app/lib /p0-app/templates /p0-app/js /p0-app/css custom_apps/rhwp/
php occ app:enable rhwp
find custom_apps/rhwp/lib custom_apps/rhwp/templates -name '*.php' -exec php -l {} \;
