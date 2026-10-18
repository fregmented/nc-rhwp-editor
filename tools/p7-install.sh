#!/bin/sh
set -eu
cd /var/www/html
if [ "${P1_SUBDIR:-0}" = 1 ]; then
  printf '%s\n' '<?php' '$CONFIG = ["htaccess.RewriteBase" => "/nextcloud"];' > config/apache-pretty-urls.config.php
  php occ config:system:set overwritewebroot --value=/nextcloud
  php occ config:system:set htaccess.RewriteBase --value=/nextcloud
  php occ maintenance:update:htaccess
fi
mkdir -p custom_apps/nc-rhwp-editor
cp -R /p0-app/appinfo /p0-app/lib /p0-app/templates /p0-app/js /p0-app/css custom_apps/nc-rhwp-editor/
php occ app:enable nc-rhwp-editor
php occ app:disable firstrunwizard
for user in p0-a p0-b; do
  if ! php occ user:info "$user" >/dev/null 2>&1; then
    OC_PASS="$P0_USER_PASSWORD" php occ user:add --password-from-env "$user"
  fi
done
su -s /bin/sh www-data -c 'php /p0-tests/p2.php setup' > "/p7-artifacts/p7-$(php -r 'require "version.php"; echo $OC_Version[0];')-state.json"
find custom_apps/nc-rhwp-editor/lib custom_apps/nc-rhwp-editor/templates -name '*.php' -exec php -l {} \;
php occ status
