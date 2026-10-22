# 서버 설치 안내

작성일: 2026-10-19 (Asia/Seoul)

프로젝트 루트의 다음 두 파일을 서버의 웹 루트 밖 작업 디렉터리로 옮긴다.

- `nc-rhwp-editor-0.0.1-candidate.tar.gz`: Nextcloud 앱 설치 패키지
- `nc-rhwp-editor-0.0.1-candidate.tar.gz.sha256`: 패키지 SHA-256

Nextcloud 33~35, PHP 8.3~8.5 대상이다. PHP 8.3 독립 실행은 미검증이며 실제 검증 환경은 패키지의 보고서를 참조한다. JS·Studio·WASM·폰트가 포함되어 설치 서버에 Node.js·Rust·별도 RHWP 서버가 필요하지 않다. 기존 Nextcloud에 추가하는 앱이며 Nextcloud 자체 설치 패키지는 아니다.

## 설치

아래는 Linux 서버, Nextcloud 경로 `/var/www/nextcloud`, 웹 서버 계정 `www-data` 예시다. 실제 서버 경로·계정·PHP CLI에 맞춘다. Nextcloud가 별도의 쓰기 가능한 앱 디렉터리를 사용하면 `custom_apps`를 그 경로로 바꾼다.

1. 열린 문서의 편집 내용을 저장하고 편집 창을 닫는다. Nextcloud DB·데이터·설정과 기존 앱 폴더를 함께 백업한다.
2. 파일을 업로드한 작업 디렉터리에서 체크섬을 확인한다.

```sh
sha256sum -c nc-rhwp-editor-0.0.1-candidate.tar.gz.sha256
```

3. 업데이트라면 먼저 앱을 비활성화하고 기존 `custom_apps/nc-rhwp-editor` 폴더를 웹 루트 밖 백업 위치로 옮긴다. 아래 명령은 해당 앱이 설치되어 있을 때 실행한다. 이전 개발 앱 `rhwp`를 쓰고 있다면 그 앱도 비활성화한다.

```sh
sudo -u www-data php /var/www/nextcloud/occ app:disable nc-rhwp-editor
```

4. 대상 `custom_apps/nc-rhwp-editor`가 없는 상태에서 설치한다. 기존 폴더에 덮어 풀지 않는다.

```sh
sudo mkdir -p /var/www/nextcloud/custom_apps
sudo tar -xzf nc-rhwp-editor-0.0.1-candidate.tar.gz -C /var/www/nextcloud/custom_apps
cd /var/www/nextcloud/custom_apps/nc-rhwp-editor
sha256sum -c MANIFEST.sha256
sudo chown -R www-data:www-data /var/www/nextcloud/custom_apps/nc-rhwp-editor
cd /var/www/nextcloud
sudo -u www-data php occ upgrade
sudo -u www-data php occ app:enable nc-rhwp-editor
```

5. Files 화면을 새로고침한 뒤 HWP/HWPX **사본**으로 열기·수정·저장·재열기와 읽기 전용 권한을 확인한다. 원본 저장 전에는 설치 환경의 백업과 복구 절차를 확인한다.

기본 문서 제한은 16 MiB다. 필요하면 PHP·웹 서버의 요청 크기 및 메모리 제한을 함께 검토한다. 앱의 설정 예시는 다음과 같다.

```sh
sudo -u www-data php /var/www/nextcloud/occ config:app:set nc-rhwp-editor max_document_bytes --value=16777216
```

## 패키지 상태와 복구

이 패키지는 기존 시험 증거와 현재 빌드의 일치를 확인한 **0.0.1 설치 후보**다. 정식 서명·태그가 없는 상태이며 `RELEASE-STATUS.json`의 `candidate-not-for-production` 표시를 유지한다. 서버별 운영 검증 범위와 잔여 항목은 압축 내부 `docs/P6-release-checklist.md`, 수정 후 검증 결과는 `docs/review-fixes-2026-10-19.md`에서 확인한다.

패키지에는 라이선스·SBOM·전체 파일 manifest 및 대응 소스 `SOURCE.tar.gz`가 포함된다. 대응 소스는 빌드가 필요할 때 웹 루트 밖에 푼다. 환경 파일·개인 문서·개발용 node_modules는 포함하지 않는다.

문제가 생기면 미저장 편집 사본을 확보하고 앱을 비활성화한 뒤 DB·데이터·설정·앱 버전이 일치하는 백업으로 복구한다. 서버 데이터의 복구본은 확인 없이 삭제하지 않는다.
