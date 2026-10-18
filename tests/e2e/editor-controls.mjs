/** 기존 통합 시나리오가 호스트 로딩/오류 UI와 RHWP 내부 메뉴를 함께 조회한다. */
export async function editorControl(page, selector) {
  await page.waitForFunction(selector => document.querySelector(selector)
    || document.querySelector('#rhwp-editor iframe')?.contentDocument?.querySelector(selector), selector, { timeout: 120000 })
  const inHost = await page.locator(selector).count() > 0
  const surface = inHost ? page : page.frameLocator('#rhwp-editor iframe')
  const locator = surface.locator(selector)
  if (inHost) return locator
  const prepare = async () => {
    if (!selector.startsWith('#save-as') && await surface.locator('#save-as-dialog[open]').count()) {
      await surface.locator('#cancel-save-as').click()
    }
    if (await locator.isVisible()) return
    const title = surface.locator('[data-menu=file] > .menu-title')
    if (!await surface.locator('#save').isVisible()) await title.click()
    if (selector.startsWith('#save-as')) await surface.locator('#show-save-as').click()
  }
  // 실제 사용자 동작으로 메뉴/이름 입력 영역을 연 뒤 기존 시나리오를 수행한다.
  for (const method of ['click', 'fill', 'check', 'uncheck']) {
    const original = locator[method].bind(locator)
    locator[method] = async (...args) => { await prepare(); return original(...args) }
  }
  const wait = locator.waitFor.bind(locator)
  locator.waitFor = options => wait({ state: 'attached', ...options })
  return locator
}
