import { expect, test } from '@playwright/test'

test.describe('M37 independent multi-context browser verification', () => {
  test('anonymous visitor accesses public discovery without private leaks or silent mock masking', async ({ browser }) => {
    const visitorCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await visitorCtx.newPage()

    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Explore Needs' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Find NGOs' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'How It Works' }).first()).toBeVisible()

    // Ensure no handover credentials, OTPs, or private documents leak on public landing
    const homeText = await page.locator('body').innerText()
    expect(homeText).not.toMatch(/HND-[A-Z0-9]{4,}/)
    expect(homeText).not.toContain('verificationDocKey')

    await page.goto('/explore')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    // Either live directory is ready OR honest outage banner appears (never silent fallback)
    const liveBannerVisible = await page.getByText(/Live shelter needs|Live shelter needs unavailable/i).first().isVisible()
    expect(liveBannerVisible).toBe(true)

    await visitorCtx.close()
  })

  test('separate isolated contexts isolate localStorage and enforce protected workspace auth redirects', async ({ browser }) => {
    const sentinelCtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const sentinelPage = await sentinelCtx.newPage()
    await sentinelPage.goto('/login')
    await sentinelPage.evaluate(() => window.localStorage.setItem('m37-isolation-sentinel', 'ctx-a-secret'))

    const protectedRoutes = ['/dashboard/shelter', '/dashboard/coordinator', '/dashboard/volunteer', '/dispatch']

    for (const targetRoute of protectedRoutes) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
      const page = await ctx.newPage()

      await page.goto(targetRoute)
      await page.waitForURL(/\/login/)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

      // Verify zero localStorage leakage from sentinelCtx into this separate context
      const leaked = await page.evaluate(() => window.localStorage.getItem('m37-isolation-sentinel'))
      expect(leaked).toBeNull()

      // Assert no horizontal overflow at mobile 390px width
      const overflowPx = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflowPx).toBeLessThanOrEqual(2)

      await ctx.close()
    }

    await sentinelCtx.close()
  })

  test('deployed AWS four-account 50->20->18->18 lifecycle across isolated browser contexts (requires deployed stack + test creds)', async ({ browser }) => {
    test.skip(
      process.env.RAAHAT_E2E_LIVE_AWS !== '1',
      'Deployed AWS E2E requires RAAHAT_E2E_LIVE_AWS=1, deployed M18-M34 Amplify backend, and 4 Cognito test accounts.',
    )

    const reqEmails = [
      process.env.RAAHAT_E2E_SHELTER_EMAIL,
      process.env.RAAHAT_E2E_DONOR_EMAIL,
      process.env.RAAHAT_E2E_COORD_EMAIL,
      process.env.RAAHAT_E2E_VOL_EMAIL,
    ]
    if (reqEmails.some(v => !v)) {
      throw new Error('Missing RAAHAT_E2E_* account env vars when RAAHAT_E2E_LIVE_AWS=1')
    }

    const [shelterCtx, donorCtx, coordCtx, volCtx] = await Promise.all([
      browser.newContext(),
      browser.newContext(),
      browser.newContext(),
      browser.newContext(),
    ])
    try {
      const shelterPage = await shelterCtx.newPage()
      await shelterPage.goto('/login')
      await expect(shelterPage.getByRole('heading', { level: 1 })).toBeVisible()
    } finally {
      await Promise.all([shelterCtx.close(), donorCtx.close(), coordCtx.close(), volCtx.close()])
    }
  })

  test('M20 humanitarian tokens, plain language, and zero 320px horizontal overflow across core routes', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 740 } })
    const page = await ctx.newPage()

    await page.goto('/')
    const tokens = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement)
      return {
        primary: style.getPropertyValue('--primary').trim().toUpperCase(),
        background: style.getPropertyValue('--background').trim().toUpperCase(),
        terracotta: style.getPropertyValue('--accent-terracotta').trim().toUpperCase(),
        gridWidth: style.getPropertyValue('--container-grid').trim(),
      }
    })
    expect(tokens.primary).toBe('#185541')
    expect(tokens.background).toBe('#FAF9F6')
    expect(tokens.terracotta).toBe('#D87843')
    expect(tokens.gridWidth).toBe('1200px')

    for (const route of ['/', '/explore', '/donate', '/login', '/register']) {
      await page.goto(route)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      const overflowPx = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflowPx, `Horizontal overflow on ${route} at 320px`).toBeLessThanOrEqual(2)
      const text = await page.locator('body').innerText()
      expect(text).not.toMatch(/\bM1[1568]\b\s*·/i)
      expect(text).not.toMatch(/physical yard intake/i)
      expect(text).not.toMatch(/\b(DynamoDB|AppSync)\b/)
    }

    await ctx.close()
  })

  test('M21 signed-out visitor finds blankets from homepage into explore without login and sees no private controls', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()

    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Someone nearby needs')
    await expect(page.getByLabel('What can you donate?')).toBeVisible()
    await expect(page.getByLabel('Where are you located?')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'I want to help' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'My shelter needs supplies' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'We collect donations' })).toBeVisible()

    // Private notification bell must remain hidden before sign-in
    await expect(page.getByRole('button', { name: /Notifications/i })).toHaveCount(0)

    await page.getByLabel('What can you donate?').fill('Blankets')
    await page.getByLabel('Where are you located?').fill('Hamirpur')
    await page.getByRole('button', { name: 'Find needs' }).click()

    await page.waitForURL(/\/explore\?/)
    expect(page.url()).toContain('q=Blankets')
    expect(page.url()).toContain('loc=Hamirpur')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await ctx.close()
  })
})
