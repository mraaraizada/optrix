import assert from 'node:assert/strict'
import { setTimeout } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { fictionalResume } from './fixtures/resume.mjs'

const base = process.env.E2E_BASE_URL || 'http://localhost:5173'
const mailpit = process.env.E2E_MAILPIT_URL || 'http://127.0.0.1:8025'
const operator = process.env.E2E_OPERATOR || 'candidate@example.test'
const local = new Set(['localhost', '127.0.0.1', '[::1]'])
if (![base, mailpit].every((url) => local.has(new URL(url).hostname)) || !operator.endsWith('.test')) {
  throw new Error('The browser test needs loopback services and a fictional .test operator address.')
}
const password = 'Startupreach-E2E-Example-1'
const started = Date.now()
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
})

async function lookupMessage(subject) {
  for (let tries = 0; tries < 24; tries += 1) {
    const response = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${operator}`)}`)
    assert.ok(response.ok)
    const { messages } = await response.json()
    const message = messages?.find((entry) => entry.Subject.includes(subject) && Date.parse(entry.Created) >= started - 3000)
    if (message) {
      const detail = await fetch(`${mailpit}/api/v1/message/${message.ID}`)
      assert.ok(detail.ok)
      return detail.json()
    }
    await setTimeout(450)
  }
  throw new Error(`No matching Mailpit message for ${subject}`)
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const crashes = []
  page.on('pageerror', (error) => crashes.push(error.message))
  await page.goto(base)
  await page.getByRole('heading', { name: 'Your next opportunity starts with the right connection.' }).waitFor()
  await page.getByRole('navigation', { name: 'Preview stages' }).getByRole('button', { name: 'Profile' }).click()
  await page.getByRole('button', { name: 'See example matches' }).click()
  await page.getByRole('button', { name: 'Preview a draft for Ira Rao' }).click()
  await page.getByLabel('Subject').fill('Preview introduction')
  await page.getByRole('button', { name: 'Review example draft' }).click()
  await page.getByRole('button', { name: 'Example reviewed' }).waitFor()
  await page.locator('.landing-intro').getByRole('link', { name: 'Get started' }).click()
  await page.getByLabel('Full name').fill('Asha Fictional')
  await page.getByLabel('Email address').fill(operator)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Create your account' }).click()
  const verification = await lookupMessage('optrix. | Your verification code')
  const code = verification.Text.match(/code is (\d{6})/)?.[1]
  assert.ok(code)
  await page.getByLabel('Verification code').fill(code)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Verify your email' }).click()
  await page.waitForURL('**/dashboard#profile')
  const workspace = page.getByRole('navigation', { name: 'Workspace' })
  const main = page.getByRole('main')
  const heading = main.getByRole('heading', { level: 1 })
  await heading.filter({ hasText: 'Build your profile' }).waitFor()
  assert.equal(await main.getByRole('heading', { name: 'Overview' }).count(), 0)
  for (const [link, title] of [
    ['Overview', 'Overview'], ['Discover founders', 'Discover founders'], ['Saved founders', 'Saved founders'],
    ['Email drafts', 'Email drafts'], ['Outreach', 'Outreach'], ['Settings', 'Settings'], ['My profile', 'Build your profile'],
  ]) {
    const item = workspace.getByRole('link', { name: link, exact: true })
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await item.click()
    await heading.filter({ hasText: title }).waitFor()
    assert.equal(await heading.count(), 1)
    assert.equal(await item.getAttribute('aria-current'), 'page')
    assert.equal(await main.locator('.dashboard-section').count(), link === 'Overview' ? 0 : 1)
    await page.waitForFunction(() => window.scrollY === 0)
  }
  const input = page.locator('input[type=file]')
  await input.setInputFiles({ name: 'invalid.pdf', mimeType: 'application/pdf', buffer: Buffer.from('invalid') })
  await page.getByText('This file does not have a valid PDF header.').waitFor()
  await input.setInputFiles({ name: 'fixture-resume.pdf', mimeType: 'application/pdf', buffer: Buffer.from(fictionalResume()) })
  await page.getByText('fixture-resume.pdf', { exact: true }).waitFor()
  assert.match(await page.getByLabel('CV text or excerpt').inputValue(), /Computer Science at Fixture Institute/)
  await page.getByRole('button', { name: 'Extract profile details' }).click()
  await page.getByRole('button', { name: 'Apply to profile form' }).click()
  assert.equal(await page.getByLabel('Display name').inputValue(), 'Asha Fictional')
  assert.equal(await page.getByLabel('Institution').inputValue(), 'Fixture Institute')
  assert.equal(await page.getByLabel('Company', { exact: true }).inputValue(), 'Fixture Studio')
  assert.equal(await page.getByLabel('Skill name').inputValue(), 'React')
  await page.getByLabel('Skill name').fill('ReactJS')
  await page.getByRole('button', { name: 'Continue to preferences' }).click()
  assert.equal(await page.getByLabel('Career objective').inputValue(), 'Build accessible tools')
  assert.equal(await page.getByLabel('Interests').inputValue(), 'Testing')
  await page.getByLabel('Target roles').fill('Frontend')
  await page.getByLabel('Sectors').fill('Developer tools')
  await page.getByRole('button', { name: 'Confirm and save profile' }).click()
  await page.getByText('Profile confirmed.').waitFor()
  await workspace.getByRole('link', { name: 'Discover founders', exact: true }).click()
  await page.getByRole('link', { name: 'View profile' }).first().click()
  const founderPath = page.url()
  assert.equal(await main.getByRole('heading', { name: 'Discover founders' }).count(), 0)
  await page.getByRole('heading', { name: 'Source evidence' }).waitFor()
  await page.getByRole('heading', { name: 'Fixture Founder', exact: true }).waitFor()
  await page.getByText('Fixture Institute', { exact: true }).waitFor()
  await page.getByRole('heading', { name: 'Contact verification' }).waitFor()
  await page.getByText('Historical publication; current use unconfirmed', { exact: true }).waitFor()
  await page.getByText('Individual checks and history', { exact: true }).click()
  await page.getByText('Matches company domain', { exact: true }).waitFor()
  await page.getByRole('heading', { name: 'Supplied DNS attempts' }).waitFor()
  await page.getByRole('link', { name: 'Directory research and costs' }).click()
  await page.getByRole('heading', { name: 'Research effort and cost' }).waitFor()
  await workspace.getByRole('link', { name: 'Discover founders', exact: true }).click()
  await page.getByRole('link', { name: 'View profile' }).first().click()
  await page.getByRole('button', { name: 'Save founder', exact: true }).click()
  await page.getByRole('button', { name: 'Remove from saved' }).waitFor()
  await workspace.getByRole('link', { name: 'Saved founders', exact: true }).click()
  await page.getByRole('region', { name: 'Saved founders', exact: true }).getByRole('link', { name: 'View profile' }).waitFor()
  await page.getByRole('link', { name: 'View profile' }).first().click()
  await page.getByRole('link', { name: 'Back to saved founders' }).waitFor()
  await page.goBack()
  await heading.filter({ hasText: 'Saved founders' }).waitFor()
  await page.getByRole('link', { name: 'View profile' }).first().click()
  await page.getByRole('button', { name: 'Generate draft' }).click()
  await page.getByRole('heading', { name: 'Outreach draft' }).waitFor()
  await page.getByRole('heading', { name: 'Evidence used in this revision' }).waitFor()
  const draftPath = page.url()
  assert.equal(new URL(page.url()).pathname, '/dashboard')
  assert.equal(new URL(page.url()).hash, '#draft-editor')
  await page.getByLabel('Subject').fill('Self-test fixture')
  await page.getByRole('button', { name: 'Save revision' }).click()
  await page.getByText('New revision saved.').waitFor()
  await page.getByRole('button', { name: 'Approve this revision' }).click()
  await page.getByRole('button', { name: 'Send self-test' }).click()
  const captured = await lookupMessage('[optrix. self-test] Self-test fixture')
  assert.deepEqual(captured.To.map((address) => address.Address), [operator])
  await page.getByRole('button', { name: 'Confirm seen in capture inbox' }).click()
  await page.getByText('Receipt recorded.', { exact: true }).waitFor()
  await page.getByRole('link', { name: 'Outreach', exact: true }).click()
  await page.getByRole('heading', { name: 'Activity history' }).waitFor()
  await page.getByRole('link', { name: 'Overview', exact: true }).click()
  await page.reload()
  await page.getByRole('link', { name: 'Test receipt confirmed', exact: true }).first().waitFor()
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Work mode').selectOption('Remote')
  await page.getByLabel('Experience level').selectOption('Student')
  await page.getByRole('button', { name: 'Save preferences' }).click()
  await page.getByText('Preferences saved.', { exact: true }).waitFor()
  await page.locator('summary[aria-label="Account menu"]').click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.waitForURL((url) => ['/', '/login'].includes(url.pathname))
  if (new URL(page.url()).pathname === '/') await page.getByRole('link', { name: 'Sign in', exact: true }).first().click()
  await page.getByLabel('Email address').fill(operator)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('heading', { name: 'Overview', level: 1 }).waitFor()
  await page.getByRole('link', { name: 'Test receipt confirmed', exact: true }).first().waitFor()

  const responsiveViews = [
    ['/', 'Your next opportunity starts with the right connection.'], ['/sample', 'Sample directory'],
    ['/login', 'Sign in'], ['/register', 'Create your account'], ['/verify', 'Verify your email'],
    ['/resend', 'Resend verification'], ['/forgot', 'Reset your password'], ['/reset', 'Set a new password'],
    ['/dashboard', 'Overview'], ['/dashboard#discover', 'Discover founders'], ['/dashboard#saved', 'Saved founders'],
    ['/dashboard#drafts', 'Email drafts'], ['/dashboard#outreach', 'Outreach'], ['/dashboard#profile', 'My profile'],
    ['/dashboard#research', 'Directory research'], ['/dashboard#settings', 'Settings'],
    [founderPath, 'Fixture Founder'], [draftPath, 'Outreach draft'],
  ]
  for (const width of [320, 375, 390, 430, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    for (const [url, title] of responsiveViews) {
      await page.goto(new URL(url, base).href)
      await page.getByRole('heading', { name: title, level: 1 }).waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `No horizontal overflow on ${url} at ${width}px`)
    }
    await page.goto(new URL('/dashboard#settings', base).href)
    await page.getByRole('heading', { name: 'Settings', level: 1 }).waitFor()
    if (width === 375) {
      await page.getByRole('button', { name: 'Open navigation' }).click()
      await page.getByRole('navigation', { name: 'Workspace' }).waitFor()
      await page.keyboard.press('Escape')
      assert.equal(await page.getByRole('button', { name: 'Open navigation' }).getAttribute('aria-expanded'), 'false')
    }
  }

  await page.keyboard.press('Tab')
  assert.ok(await page.evaluate(() => document.activeElement !== document.body))
  assert.deepEqual(crashes, [])
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await page.getByLabel('Confirm password').fill(password)
  await page.getByRole('button', { name: 'Delete account', exact: true }).click()
  await page.locator('.landing-intro').getByRole('link', { name: 'Get started' }).waitFor()
  console.log('Browser verification, discovery, drafting, Mailpit capture, history, and responsive checks passed.')
} finally {
  await browser.close()
}
