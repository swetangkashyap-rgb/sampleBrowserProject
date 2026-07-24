import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const USER = 'admin';
const PASS = '4uyF+^IcTr5Y';
const SCREEN_DIR = path.join(process.cwd(), 'screenshots');

fs.mkdirSync(SCREEN_DIR, { recursive: true });

async function shot(page, name) {
  const file = path.join(SCREEN_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  console.log(`screenshot: ${name}`);
  return file;
}

async function dismissPopups(page) {
  const candidates = [
    page.getByRole('button', { name: /accept|agree|got it|close|dismiss|skip|not now|ok/i }),
    page.locator('[aria-label="Close"]'),
    page.locator('button.close'),
  ];
  for (const loc of candidates) {
    try {
      const el = loc.first();
      if (await el.isVisible({ timeout: 800 })) await el.click({ timeout: 1000 });
    } catch {}
  }
}

async function login(page) {
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2000);
  await shot(page, '01-login');

  // Classic login form
  const user = page.locator('#user_name, input[name="user_name"]').first();
  const pass = page.locator('#user_password, input[name="user_password"]').first();
  await user.waitFor({ state: 'visible', timeout: 60000 });
  await user.fill(USER);
  await pass.fill(PASS);
  await shot(page, '02-login-filled');

  await Promise.all([
    page.waitForURL((url) => !url.toString().includes('login.do'), { timeout: 120000 }).catch(() => {}),
    page.locator('#sysverb_login, button:has-text("Log in"), input[type="submit"]').first().click(),
  ]);

  await page.waitForTimeout(5000);
  await dismissPopups(page);
  await shot(page, '03-after-login');
  console.log('Logged in. URL:', page.url());
}

async function openFilterNavigator(page) {
  // Ensure we're on classic UI with navigator
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(4000);
  await dismissPopups(page);
  await shot(page, '04-home');
}

async function searchAndOpen(page, query, linkText) {
  // Try Polaris filter
  const filter = page.locator('input[aria-label="Filter navigator"], input#filter, input[placeholder*="Filter"]').first();
  if (await filter.isVisible({ timeout: 5000 }).catch(() => false)) {
    await filter.fill('');
    await filter.fill(query);
    await page.waitForTimeout(1500);
    await shot(page, `05-filter-${query.replace(/\s+/g, '-')}`);
    const link = page.getByRole('link', { name: new RegExp(linkText || query, 'i') }).first();
    if (await link.isVisible({ timeout: 5000 }).catch(() => false)) {
      await link.click();
      await page.waitForTimeout(4000);
      return true;
    }
  }
  return false;
}

async function createWorkspaceViaUIBuilder(page) {
  // Go directly to UI Builder
  await page.goto(`${BASE}/now/builder/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(6000);
  await dismissPopups(page);
  await shot(page, '06-ui-builder');

  // Click Create / Create experience
  const createBtn = page.getByRole('button', { name: /create/i }).first();
  if (await createBtn.isVisible({ timeout: 10000 }).catch(() => false)) {
    await createBtn.click();
    await page.waitForTimeout(2000);
    await shot(page, '07-create-menu');
  }

  // Prefer "Experience" or "Workspace"
  const experienceOpt = page.getByRole('menuitem', { name: /experience|workspace/i })
    .or(page.getByText(/create experience|new experience|workspace/i))
    .first();
  if (await experienceOpt.isVisible({ timeout: 5000 }).catch(() => false)) {
    await experienceOpt.click();
    await page.waitForTimeout(3000);
  }

  await shot(page, '08-create-experience');

  // Fill name POD 3
  const nameInput = page.locator('input[name*="name" i], input[aria-label*="name" i], input[placeholder*="name" i]').first();
  if (await nameInput.isVisible({ timeout: 8000 }).catch(() => false)) {
    await nameInput.fill('POD 3');
  }

  // Select workspace type if present
  const workspaceType = page.getByText(/workspace/i).first();
  if (await workspaceType.isVisible({ timeout: 3000 }).catch(() => false)) {
    await workspaceType.click().catch(() => {});
  }

  await shot(page, '09-named-pod3');

  // Continue / Create / Next
  for (const label of [/create$/i, /continue/i, /next/i, /done/i, /save/i]) {
    const btn = page.getByRole('button', { name: label }).first();
    if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await btn.click();
      await page.waitForTimeout(3000);
      break;
    }
  }

  await shot(page, '10-workspace-created');
  console.log('UI Builder URL:', page.url());
}

async function createDashboardWithIncidents(page) {
  // Create Platform Analytics / Performance Analytics style dashboard via classic modules
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(3000);

  // Direct URL to dashboards list (works on many PDIs)
  await page.goto(`${BASE}/$pa_dashboard.do`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2000);

  // Prefer Analytics Center / Platform Analytics Library
  await page.goto(`${BASE}/now/platform-analytics-workspace/home`, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(5000);
  await shot(page, '11-analytics');

  // Also open incident list in a known workspace-friendly view
  await page.goto(`${BASE}/incident_list.do?sysparm_query=active%3Dtrue&sysparm_view=`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(4000);
  await shot(page, '12-incidents');
}

async function main() {
  const browser = await chromium.launch({
    headless: false,
    slowMo: 80,
    args: ['--start-maximized'],
  });
  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);

  try {
    await login(page);
    await openFilterNavigator(page);
    await createWorkspaceViaUIBuilder(page);
    await createDashboardWithIncidents(page);

    // Leave browser open for inspection
    console.log('Done with automated steps. Browser will stay open for 10 minutes.');
    await page.waitForTimeout(10 * 60 * 1000);
  } catch (err) {
    console.error('ERROR:', err);
    await shot(page, 'error');
    await page.waitForTimeout(60000);
    throw err;
  } finally {
    await browser.close();
  }
}

main();
