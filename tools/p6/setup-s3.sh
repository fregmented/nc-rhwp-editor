#!/bin/sh
set -eu
cd /var/www/html
if ! php occ status --output=json | grep -q '"installed":true'; then
  php occ maintenance:install --database sqlite --database-name nextcloud \
    --admin-user "$NEXTCLOUD_ADMIN_USER" --admin-pass "$NEXTCLOUD_ADMIN_PASSWORD"
fi
php occ config:system:set trusted_domains 0 --value="${P6_PUBLIC_HOST:-proxy}"
php occ config:system:set trusted_domains 1 --value=nextcloud-s3
php occ app:disable firstrunwizard
php occ app:enable files_versions
sh /p0-tools/install-p1.sh
php /p0-tests/p0.php setup
php /p0-tests/p0.php check
php /p0-tests/p2.php setup
