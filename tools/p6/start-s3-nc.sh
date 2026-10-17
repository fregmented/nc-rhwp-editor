#!/bin/sh
set -eu
mkdir -p /var/www/html/config
cp -n /usr/src/nextcloud/config/*.php /var/www/html/config/
cp /p0-tools/p6/objectstore.config.php /var/www/html/config/p6-objectstore.config.php
chown -R www-data:www-data /var/www/html/config
exec sh /p0-tools/start-p1.sh
