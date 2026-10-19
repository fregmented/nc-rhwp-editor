import assert from 'node:assert/strict'

// 로그인 세션으로 서버가 발급한 토큰을 읽되 Files의 다른 앱 JS는 실행하지 않는다.
export async function fixtureHeaders(context, base) {
  const response = await context.request.get(`${base}/index.php/apps/files/`)
  assert.equal(response.status(), 200, 'fixture 토큰 페이지 인증')
  const html = await response.text()
  assert.ok(/<head\b[^>]*\bdata-user="[^"]+"/i.test(html), 'fixture 로그인 사용자 확인')
  const token = html.match(/<head\b[^>]*\bdata-requesttoken="([^"]+)"/i)?.[1]
  assert.ok(token, '인증된 Nextcloud 페이지의 CSRF 토큰')
  return { requesttoken: token }
}
