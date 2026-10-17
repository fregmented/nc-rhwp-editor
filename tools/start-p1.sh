#!/bin/sh
set -eu
# 브라우저 테스트도 secure context에서 실행하여 서비스워커 검증이 무력화되지 않게 한다.
if [ "${P1_SUBDIR:-0}" = 1 ]; then
  echo 'Alias /nextcloud /var/www/html' > /etc/apache2/conf-enabled/rhwp-subdir.conf
fi
if [ ! -f /etc/ssl/certs/ssl-cert-snakeoil.pem ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj /CN=nextcloud \
    -keyout /etc/ssl/private/ssl-cert-snakeoil.key \
    -out /etc/ssl/certs/ssl-cert-snakeoil.pem 2>/dev/null
fi
a2enmod ssl >/dev/null
a2ensite default-ssl >/dev/null
exec /entrypoint.sh apache2-foreground
