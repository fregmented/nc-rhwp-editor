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

설정값은 **512~104857600 범위의 바이트 정수**여야 한다. `16M`, `100MB`, 빈 값이나 범위 밖 숫자는 허용하지 않는다.

### 최대 100 MiB 설정

100 MiB는 104857600바이트이며 100 MB(100000000바이트) 파일도 포함한다. 이 상한 변경을 포함한 서버 코드를 먼저 배포해야 한다. 기존 64 MiB 상한 버전에서는 아래 값을 설정하면 503이 발생한다.

Podman의 `nextcloud` 컨테이너에서는 다음과 같이 설정한다.

```sh
sudo podman exec -u www-data nextcloud php /var/www/html/occ config:app:set nc-rhwp-editor max_document_bytes --value=104857600
```

현재 메모리 검사는 요청 시점의 PHP 가용 메모리가 `설정 제한 × 4 + 16 MiB` 이상이어야 한다. 100 MiB 설정에는 요청이 이미 사용 중인 메모리 외에 416 MiB가 필요하다. 웹 요청을 처리하는 PHP의 `memory_limit`을 512M 이상에서 검토하고, 가용 메모리가 부족하면 더 높이거나 문서 제한을 낮춘다. CLI 설정만 변경해서는 웹 요청에 적용되지 않을 수 있다. 웹 서버·프록시의 요청 크기 제한도 저장할 바이트 크기보다 커야 한다.

100 MiB 문서의 실제 RHWP 열기·편집·저장 성능은 미검증이다. HWPX의 압축 해제 합계 128 MiB 및 개별 XML 8 MiB 검사는 별도 보호 장치로 유지되므로 파일 크기만으로 모든 문서의 열기를 보장하지 않는다.

## 문서를 열 때 503이 발생하는 경우

개발자 도구의 Network에서 `/api/files/{id}/meta` 응답 본문의 `code`를 확인한다.
`invalid_size_configuration`이면 문서 내용 검사 전에 `max_document_bytes` 설정이 거절된 것이다.
현재 값을 확인하고 위 명령으로 16777216(16 MiB)로 설정한 뒤 문서를 다시 연다.

```sh
sudo -u www-data php /var/www/nextcloud/occ config:app:get nc-rhwp-editor max_document_bytes
```

이 오류는 위 설정 변경으로 해소할 수 있으며 앱 재설치가 필요하지 않다. 다른 `code`이거나 JSON 응답이 아니면 같은 원인으로 단정하지 말고 Nextcloud 및 웹 서버 로그를 확인한다.

## 패키지 상태와 복구

이 패키지는 기존 시험 증거와 현재 빌드의 일치를 확인한 **0.0.1 설치 후보**다. 정식 서명·태그가 없는 상태이며 `RELEASE-STATUS.json`의 `candidate-not-for-production` 표시를 유지한다. 서버별 운영 검증 범위와 잔여 항목은 압축 내부 `docs/P6-release-checklist.md`, 수정 후 검증 결과는 `docs/review-fixes-2026-10-19.md`에서 확인한다.

패키지에는 라이선스·SBOM·전체 파일 manifest 및 대응 소스 `SOURCE.tar.gz`가 포함된다. 대응 소스는 빌드가 필요할 때 웹 루트 밖에 푼다. 환경 파일·개인 문서·개발용 node_modules는 포함하지 않는다.

문제가 생기면 미저장 편집 사본을 확보하고 앱을 비활성화한 뒤 DB·데이터·설정·앱 버전이 일치하는 백업으로 복구한다. 서버 데이터의 복구본은 확인 없이 삭제하지 않는다.
