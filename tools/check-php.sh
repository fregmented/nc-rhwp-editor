#!/bin/sh
set -eu
cd /var/www/html
install_app() {
  mkdir -p custom_apps/rhwp
  cp -R /p0-app/appinfo /p0-app/lib custom_apps/rhwp/
}
install_app
find custom_apps/rhwp/appinfo custom_apps/rhwp/lib /p0-tests -name '*.php' -exec php -l {} \;
php occ app:enable rhwp
php -r 'require "/var/www/html/lib/base.php"; $app = new \OCA\Rhwp\AppInfo\Application(); echo get_class($app), "\n";'
php occ app:disable rhwp
php occ app:enable rhwp
php /p0-tests/p0.php setup
php /p0-tests/p0.php check
php /p0-tests/p0.php revoke
php /p0-tests/p0.php revoked
php occ app:remove rhwp
test ! -e custom_apps/rhwp/appinfo/info.xml
install_app
php occ app:enable rhwp
php occ status
