#!/bin/sh
set -eu
cd /var/www/html
test -f /tmp/nc-rhwp-editor-candidate.tar.gz
php /p0-tests/p6.php snapshot
php occ app:disable nc-rhwp-editor
# 개발 버전 0.0.0 -> 후보 버전의 앱 업그레이드 경로. 사용자 파일에는 접근하지 않는다.
php occ config:app:set nc-rhwp-editor installed_version --value=0.0.0
# 이전 배포의 불필요한 PHP/자산을 남기지 않도록 앱 폴더를 웹 루트 밖에 보관한다.
old_app="/tmp/p6-old-app-$$"
test ! -e "$old_app"
mv custom_apps/nc-rhwp-editor "$old_app"
tar -xzf /tmp/nc-rhwp-editor-candidate.tar.gz -C custom_apps
cd custom_apps/nc-rhwp-editor
sha256sum -c MANIFEST.sha256 > /tmp/p6-manifest.log
cd /var/www/html
php occ upgrade
php occ app:enable nc-rhwp-editor
php /p0-tests/p6.php version
php /p0-tests/p6.php package > /tmp/p6-package-check.log
php /p0-tests/p6.php preserved
php occ app:disable nc-rhwp-editor
php occ app:enable nc-rhwp-editor
php /p0-tests/p6.php preserved
php occ app:remove nc-rhwp-editor
test ! -e custom_apps/nc-rhwp-editor/appinfo/info.xml
tar -xzf /tmp/nc-rhwp-editor-candidate.tar.gz -C custom_apps
php occ app:enable nc-rhwp-editor
php /p0-tests/p6.php preserved
echo 'PASS: 패키지 무결성·개발 버전 업그레이드·비활성화·제거·재설치'
