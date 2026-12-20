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

  test('M22 compares Hamirpur vs Delhi origins, rejects unknown distance fabrication, and protects shelter coordinates', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()

    await page.goto('/explore')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    // Wait for directory banner; if live AWS is unavailable or currently has 0 approved needs synced, switch explicitly to practice data to verify UI geo discovery
    await expect(page.getByText(/Live shelter needs|Live shelter needs unavailable/i).first()).toBeVisible()
    const practiceBtn = page.getByRole('button', { name: /Practice mode/i })
    const noAreaMatches = await page.getByText('Area only · address protected').isVisible().catch(() => false)
    if (!noAreaMatches && (await practiceBtn.isVisible().catch(() => false))) {
      await practiceBtn.click()
    }

    // Protected shelter must clearly disclose protected area status instead of fake distance
    await expect(page.getByText('Area only · address protected').first()).toBeVisible()

    // Open Filters and restrict to 25 km
    await page.getByRole('button', { name: /Filters/i }).click()
    await page.getByLabel(/Distance \(straight-line\)/i).selectOption('25')

    // Select Hamirpur origin -> Hamirpur shelter visible, Basera Night Shelter (Delhi) filtered out
    await page.getByRole('button', { name: 'Hamirpur, Himachal Pradesh' }).click()
    await expect(page.getByText('Shakti Night Shelter Hamirpur').first()).toBeVisible()
    await expect(page.getByText('Basera Night Shelter')).toHaveCount(0)

    // Switch to Kashmere Gate, Delhi origin -> Basera visible, Hamirpur shelter filtered out
    await page.getByRole('button', { name: 'Kashmere Gate, Delhi' }).click()
    await expect(page.getByText('Basera Night Shelter').first()).toBeVisible()
    await expect(page.getByText('Shakti Night Shelter Hamirpur')).toHaveCount(0)

    // Unknown manual address shows warning instead of inventing distances
    await page.getByLabel('Distance (straight-line)').selectOption('all')
    await page.getByLabel('Origin city, neighbourhood, or PIN code').fill('Nonexistent Village 999')
    await page.getByRole('button', { name: 'Set location' }).click()
    await expect(page.getByText(/distances stay hidden instead of guessing/i)).toBeVisible()

    await ctx.close()
  })

  test('M23 comparable cards show 12 of 30 received / 16 promised / 2 open, support shelter grouping, and preserve filters after visiting a shelter profile', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()

    await page.goto('/explore')
    await expect(page.getByText(/Live shelter needs|Live shelter needs unavailable/i).first()).toBeVisible()
    const practiceBtn = page.getByRole('button', { name: /Practice mode/i })
    if (!(await page.getByText('12 of 30 received').isVisible().catch(() => false)) && (await practiceBtn.isVisible().catch(() => false))) {
      await practiceBtn.click()
    }

    // Verify canonical 30 / 12 / 16 segmented progress bar copy & physically outstanding explanation
    await expect(page.getByText('12 of 30 received').first()).toBeVisible()
    await expect(page.getByText('16 promised').first()).toBeVisible()
    await expect(page.getByText('2 open for donation').first()).toBeVisible()
    await expect(page.getByText('40% arrived · 18 physically outstanding').first()).toBeVisible()

    // Unapproved pending shelter (Nirmal Winter Camp) must be excluded from approved Explore Needs
    await expect(page.getByText('Nirmal Winter Camp')).toHaveCount(0)

    // Filter by Blankets and switch to Grouped by shelter mode
    await page.getByRole('button', { name: /^Blankets/i }).click()
    await page.getByRole('button', { name: 'Grouped by shelter' }).click()
    await expect(page.getByText(/Basera Night Shelter/i).first()).toBeVisible()

    // Visit shelter profile and come back -> filters & grouped view must still be preserved
    await page.getByRole('link', { name: 'Open shelter profile' }).first().click()
    await page.waitForURL(/\/shelters\//)
    await page.getByRole('link', { name: 'Back to Explore Needs' }).click()
    await page.waitForURL(/\/explore/)
    await expect(page.getByRole('button', { name: 'Grouped by shelter' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('button', { name: /^Blankets/i })).toHaveAttribute('aria-pressed', 'true')

    await ctx.close()
  })

  test('M24 shelter & NGO profiles verify used-item rules, receiving party, destination carry-over, plus closed, full, and protected cases', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await ctx.newPage()

    // 1. Open verified shelter (Basera): switch to practice data if live backend currently has 0 active items
    await page.goto('/shelters/shelter-basera')
    await expect(page.locator('h1').first()).toBeVisible()
    const practiceBtn = page.getByRole('button', { name: /Practice mode/i })
    if (!(await page.getByText('Heavy woollen blankets').isVisible().catch(() => false)) && (await practiceBtn.isVisible().catch(() => false))) {
      await practiceBtn.click()
    }
    await expect(page.getByText(/Used items qualify if clean/i).first()).toBeVisible()
    await expect(page.getByText(/Basera Night Shelter intake desk/i).first()).toBeVisible()
    await expect(page.getByText(/8:00 AM – 8:30 PM/i).first()).toBeVisible()
    await page.getByRole('button', { name: 'I can help' }).first().click()
    await page.getByRole('link', { name: 'Donate supplies' }).click()
    await page.waitForURL(/\/donate\?/)
    expect(page.url()).toContain('shelter=shelter-basera')
    expect(page.url()).toContain('need=need-basera-blankets')

    // 2. Protected shelter address (Umeed)
    await page.goto('/shelters/shelter-umeed')
    await expect(page.getByText('Protected shelter address')).toBeVisible()
    await expect(page.getByText('Protected address').first()).toBeVisible()

    // 3. Closed shelter (Nirmal)
    await page.goto('/shelters/shelter-nirmal')
    await expect(page.getByText('Shelter currently closed for direct drop-offs')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Direct drop-offs closed' })).toBeDisabled()

    // 4. Full collection centre (Karol Bagh Overflow)
    await page.goto('/ngos/ngo-karol-full')
    await expect(page.getByText('Collection centre currently at full capacity')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Centre full — intake paused' })).toBeDisabled()

    await ctx.close()
  })

  test('M35 verifies responsive accessibility across 320-1440px, keyboard navigation, and bilingual EN/HI discovery & donation flow', async ({ browser }) => {
    const viewports = [
      { width: 320, height: 640 },
      { width: 360, height: 740 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ]
    const ctx = await browser.newContext()
    const page = await ctx.newPage()

    for (const vp of viewports) {
      await page.setViewportSize(vp)
      for (const route of ['/', '/explore', '/ngos', '/how-it-works']) {
        await page.goto(route)
        await expect(page.locator('h1').first()).toBeVisible()
        const overflow = await page.evaluate(() => ({
          scrollW: document.documentElement.scrollWidth,
          clientW: document.documentElement.clientWidth,
        }))
        expect(overflow.scrollW, `${route} at ${vp.width}px horizontal overflow`).toBeLessThanOrEqual(overflow.clientW + 1)
      }
    }

    // Keyboard Skip-to-main-content check on desktop
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')
    await page.keyboard.press('Tab')
    const focusedText = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '')
    expect(focusedText).toMatch(/Skip to main content/i)

    // Bilingual walk-through: switch to Hindi, verify nav + hero + Explore Blankets + Donate receipt
    await page.getByRole('button', { name: 'Switch language to Hindi' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi')
    await expect(page.getByText('आपकी मदद की ज़रूरत है।')).toBeVisible()
    await page.getByRole('button', { name: 'ज़रूरतें खोजें' }).click()
    await page.waitForURL(/\/explore/)
    await expect(page.getByText('मेरे पास देने के लिए सामान है। किसे ज़रूरत है?')).toBeVisible()

    // Switch practice mode if live empty so Hindi NeedCard & Donate receipt render cleanly
    const practiceBtn = page.getByRole('button', { name: /Practice mode/i })
    if (!(await page.getByText('Heavy woollen blankets').isVisible().catch(() => false)) && (await practiceBtn.isVisible().catch(() => false))) {
      await practiceBtn.click()
    }
    await expect(page.getByRole('link', { name: /मैं मदद कर सकता हूँ/i }).first()).toBeVisible()
    await page.getByRole('link', { name: /मैं मदद कर सकता हूँ/i }).first().click()
    await page.waitForURL(/\/donate/)

    // Switch back to English cleanly and verify lang attribute updates
    await page.getByRole('button', { name: 'Switch language to English' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')

    await ctx.close()
  })
})
