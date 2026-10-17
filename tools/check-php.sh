#!/bin/sh
set -eu
cd /var/www/html
if [ -d custom_apps/rhwp ]; then php occ app:disable rhwp; fi
install_app() {
  mkdir -p custom_apps/nc-rhwp-editor
  cp -R /p0-app/appinfo /p0-app/lib custom_apps/nc-rhwp-editor/
}
install_app
find custom_apps/nc-rhwp-editor/appinfo custom_apps/nc-rhwp-editor/lib /p0-tests -name '*.php' -exec php -l {} \;
php occ app:enable nc-rhwp-editor
php -r 'require "/var/www/html/lib/base.php"; $app = new \OCA\Rhwp\AppInfo\Application(); echo get_class($app), "\n";'
php occ app:disable nc-rhwp-editor
php occ app:enable nc-rhwp-editor
php /p0-tests/p0.php setup
php /p0-tests/p0.php check
php /p0-tests/p0.php revoke
php /p0-tests/p0.php revoked
php occ app:remove nc-rhwp-editor
test ! -e custom_apps/nc-rhwp-editor/appinfo/info.xml
install_app
php occ app:enable nc-rhwp-editor
php occ status
