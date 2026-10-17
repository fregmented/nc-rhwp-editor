#!/bin/sh
set -eu
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj /CN=proxy \
  -keyout /etc/ssl/private/p6.key -out /etc/ssl/certs/p6.pem 2>/dev/null
a2enmod ssl proxy proxy_http headers >/dev/null
cat > /etc/apache2/sites-enabled/000-default.conf <<EOF
<VirtualHost *:443>
  SSLEngine on
  SSLCertificateFile /etc/ssl/certs/p6.pem
  SSLCertificateKeyFile /etc/ssl/private/p6.key
  ProxyPreserveHost On
  RequestHeader set X-Forwarded-Proto "https"
  ProxyPass /nextcloud/ http://${P6_PROXY_TARGET:-nextcloud-s3}/nextcloud/
  ProxyPassReverse /nextcloud/ http://${P6_PROXY_TARGET:-nextcloud-s3}/nextcloud/
</VirtualHost>
EOF
exec apache2-foreground
