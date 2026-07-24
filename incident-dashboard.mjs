import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const EXP_ID = '8e6681cdc35a8b10ba6476ec0501312c';
const LIST_ID = '094801c1c39a8b10ba6476ec050131f2';
const SCREEN_DIR = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(SCREEN_DIR, { recursive: true });

function readCreds() {
  const raw = fs.readFileSync('creds', 'utf8');
  return {
    user: raw.match(/Username\s*-\s*(.+)/i)[1].trim(),
    pass: raw.match(/Password\s*-\s*(.+)/i)[1].trim(),
  };
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SCREEN_DIR, `${name}.png`) });
  console.log('shot', name);
}

async function dismissTour(page) {
  // Close guided tour modal
  const close = page.getByRole('button', { name: /close dialog/i });
  if (await close.isVisible({ timeout: 2000 }).catch(() => false)) {
    await close.click();
    await page.waitForTimeout(800);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  if (await page.getByRole('button', { name: /^Yes$/i }).isVisible({ timeout: 500 }).catch(() => false)) {
    await page.getByRole('button', { name: /^Yes$/i }).click();
    await page.waitForTimeout(500);
  }
}

async function openCreatePage(page) {
  await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(6000);
  await dismissTour(page);
  await shot(page, 'a0-exp');

  // Prefer Create new page, else +
  const create = page.getByRole('button', { name: /create new page/i }).first();
  if (await create.isVisible({ timeout: 5000 }).catch(() => false)) {
    await create.click();
  } else {
    // + near Pages and variants
    await page.locator('button').filter({ hasText: /^\+$/ }).first().click({ force: true }).catch(async () => {
      await page.getByRole('button', { name: '+' }).first().click({ force: true });
    });
  }
  await page.waitForTimeout(5000);
  await shot(page, 'a1-templates');
  console.log('templates', (await page.locator('body').innerText()).slice(0, 2000));
}

async function useIncidentDashboardTemplate(page) {
  // Search for incident dashboard if needed
  const search = page.getByPlaceholder(/search/i).or(page.getByRole('textbox', { name: /search/i })).first();
  if (await search.isVisible({ timeout: 3000 }).catch(() => false)) {
    await search.fill('Incident Dashboard');
    await page.waitForTimeout(2000);
    await shot(page, 'a2-search');
  }

  // Click the Incident Dashboard Template card / text
  const card = page.getByText(/Incident Dashboard Template|Number of open incidents|KPI DETAILS/i).first();
  if (await card.isVisible({ timeout: 5000 }).catch(() => false)) {
    await card.click();
    await page.waitForTimeout(1500);
  } else {
    // fallback: hover grid and click
    await page.getByText(/open incidents/i).first().click({ force: true }).catch(() => {});
    await page.waitForTimeout(1000);
  }
  await shot(page, 'a3-selected');

  const use = page.getByRole('button', { name: /use template/i }).first();
  await use.waitFor({ state: 'visible', timeout: 10000 });
  await use.click();
  await page.waitForTimeout(4000);
  await shot(page, 'a4-after-use');
  console.log('after use', (await page.locator('body').innerText()).slice(0, 2000));

  // Name the page Home or Overview
  const nameBox = page.getByRole('textbox', { name: /^Name$/i }).first();
  if (await nameBox.isVisible({ timeout: 5000 }).catch(() => false)) {
    await nameBox.fill('Home');
  }

  // Mark as landing if possible
  const landing = page.getByRole('checkbox', { name: /landing/i });
  if (await landing.isVisible({ timeout: 1500 }).catch(() => false)) {
    await landing.check({ force: true }).catch(() => {});
  }

  // Walk through remaining wizard
  for (let i = 0; i < 10; i++) {
    await shot(page, `a5-step-${i}`);
    const text = (await page.locator('body').innerText()).slice(0, 500);
    console.log('step', i, text.replace(/\s+/g, ' ').slice(0, 250));

    let clicked = false;
    for (const label of [/continue/i, /looks good/i, /^create$/i, /^next$/i, /^done$/i]) {
      const btn = page.getByRole('button', { name: label }).first();
      if (await btn.isVisible({ timeout: 800 }).catch(() => false) && (await btn.isEnabled().catch(() => false))) {
        await btn.click();
        await page.waitForTimeout(3000);
        clicked = true;
        break;
      }
    }
    if (page.url().includes('/edit/experience/')) {
      console.log('In page editor');
      break;
    }
    if (!clicked) break;
  }
  await shot(page, 'a6-created');

  // Save if in editor
  const save = page.getByRole('button', { name: /^Save$/i }).first();
  if (await save.isEnabled().catch(() => false)) {
    await save.click();
    await page.waitForTimeout(4000);
  }
}

async function createListPage(page) {
  await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(6000);
  await dismissTour(page);
  await shot(page, 'a7-exp-after-home');
  console.log('exp after home', (await page.locator('body').innerText()).slice(0, 1500));

  const create = page.getByRole('button', { name: /create new page/i }).or(page.locator('button').filter({ hasText: /^\+$/ })).first();
  // + icon next to Pages
  const plus = page.getByRole('button', { name: '+' }).first();
  if (await plus.isVisible({ timeout: 3000 }).catch(() => false)) {
    await plus.click();
  } else if (await page.getByRole('button', { name: /create new page/i }).isVisible({ timeout: 2000 }).catch(() => false)) {
    await page.getByRole('button', { name: /create new page/i }).click();
  } else {
    console.log('Could not find create page for list');
    return;
  }
  await page.waitForTimeout(5000);
  await shot(page, 'a8-list-templates');

  // Search list template
  const search = page.getByPlaceholder(/search/i).first();
  if (await search.isVisible({ timeout: 3000 }).catch(() => false)) {
    await search.fill('List');
    await page.waitForTimeout(2000);
  }
  const listTpl = page.getByText(/List page|Standard list|List/i).first();
  if (await listTpl.isVisible({ timeout: 3000 }).catch(() => false)) {
    await listTpl.click();
    await page.waitForTimeout(1000);
  }
  const use = page.getByRole('button', { name: /use template/i }).first();
  if (await use.isVisible({ timeout: 3000 }).catch(() => false)) {
    await use.click();
    await page.waitForTimeout(3000);
  } else {
    // from scratch fallback
    const scratch = page.getByText(/from scratch/i).first();
    if (await scratch.isVisible({ timeout: 2000 }).catch(() => false)) await scratch.click();
  }

  const nameBox = page.getByRole('textbox', { name: /^Name$/i }).first();
  if (await nameBox.isVisible({ timeout: 4000 }).catch(() => false)) {
    await nameBox.fill('List');
  }

  for (let i = 0; i < 8; i++) {
    let clicked = false;
    for (const label of [/continue/i, /looks good/i, /^create$/i, /^next$/i]) {
      const btn = page.getByRole('button', { name: label }).first();
      if (await btn.isVisible({ timeout: 700 }).catch(() => false) && (await btn.isEnabled().catch(() => false))) {
        await btn.click();
        await page.waitForTimeout(2500);
        clicked = true;
        break;
      }
    }
    if (page.url().includes('/edit/experience/') || !clicked) break;
  }
  await shot(page, 'a9-list-created');
}

async function verify(page) {
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(12000);
  await shot(page, 'a10-home');
  console.log('HOME', page.url(), (await page.locator('body').innerText()).slice(0, 2500));

  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(10000);
  await shot(page, 'a11-list');
  console.log('LIST', page.url(), (await page.locator('body').innerText()).slice(0, 2500));

  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(3000);
  await page.keyboard.press('Escape');
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(1000);
  await page.getByText('POD 3', { exact: true }).click();
  await page.waitForTimeout(12000);
  await shot(page, 'a12-menu');
  console.log('MENU', page.url(), (await page.locator('body').innerText()).slice(0, 2500));
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false, slowMo: 55, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);

  await openCreatePage(page);
  await useIncidentDashboardTemplate(page);
  await createListPage(page);
  await verify(page);

  console.log('\nDone. URLs:');
  console.log('  https://dev311475.service-now.com/now/pod-3/home');
  console.log('  https://dev311475.service-now.com/now/pod-3/list/' + LIST_ID);
  console.log('Browser stays open 5 minutes');
  await page.waitForTimeout(300000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
