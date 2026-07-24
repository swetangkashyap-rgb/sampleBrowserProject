import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const EXP_ID = '8e6681cdc35a8b10ba6476ec0501312c';
const HOME_ROUTE = '4cba4d09c39a8b10ba6476ec050131c9';
const HOME_SCREEN = 'ccba4d09c39a8b10ba6476ec050131bc';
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

async function dismiss(page) {
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  const close = page.getByRole('button', { name: /close dialog/i });
  if (await close.isVisible({ timeout: 500 }).catch(() => false)) await close.click().catch(() => {});
  if (await page.getByRole('button', { name: /^Yes$/i }).isVisible({ timeout: 500 }).catch(() => false)) {
    await page.getByRole('button', { name: /^Yes$/i }).click().catch(() => {});
  }
}

async function waitLoaded(page) {
  for (let i = 0; i < 30; i++) {
    const t = await page.locator('body').innerText().catch(() => '');
    if (!/Loading\.\.\./i.test(t) || t.length > 80) break;
    await page.waitForTimeout(1000);
  }
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false, slowMo: 50, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);

  // === Edit Home page: add Single column layout ===
  await page.goto(
    `${BASE}/now/builder/ui/edit/experience/${EXP_ID}/${HOME_ROUTE}/${HOME_SCREEN}`,
    { waitUntil: 'domcontentloaded', timeout: 120000 }
  );
  await page.waitForTimeout(10000);
  await dismiss(page);
  await waitLoaded(page);
  await shot(page, 'w1-editor');

  // Open Add content
  const addBtn = page.getByRole('button', { name: /add content/i }).first();
  if (await addBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
    await addBtn.click();
  } else {
    await page.locator('text=Add content').first().click({ force: true });
  }
  await page.waitForTimeout(2000);
  await shot(page, 'w2-layouts');

  // Click Single column
  const single = page.getByText('Single column', { exact: true }).first();
  await single.waitFor({ state: 'visible', timeout: 10000 });
  await single.click();
  await page.waitForTimeout(3000);
  await shot(page, 'w3-layout-added');
  console.log('after layout', (await page.locator('body').innerText()).slice(0, 1500));

  // Add Stylized Text into column
  await page.getByRole('button', { name: /add content/i }).first().click().catch(async () => {
    await page.locator('text=Add content').first().click({ force: true });
  });
  await page.waitForTimeout(1500);

  // Switch to components if on layouts tab
  const componentsTab = page.getByRole('tab', { name: /components/i }).or(page.getByText('Components', { exact: true }));
  if (await componentsTab.first().isVisible({ timeout: 2000 }).catch(() => false)) {
    await componentsTab.first().click();
    await page.waitForTimeout(1000);
  }

  const searchHost = page.locator('sn-uitbk-commons-search-box').first();
  if (await searchHost.isVisible({ timeout: 3000 }).catch(() => false)) {
    await searchHost.click({ force: true });
    await page.keyboard.type('Stylized Text', { delay: 30 });
    await page.waitForTimeout(1500);
    await shot(page, 'w4-search-text');
    const stylized = page.getByText('Stylized Text', { exact: true }).first();
    if (await stylized.isVisible({ timeout: 3000 }).catch(() => false)) {
      await stylized.click();
      await page.waitForTimeout(2000);
      await page.getByRole('button', { name: /cancel/i }).click().catch(() => {});
      await page.waitForTimeout(1000);
    }
  }
  await shot(page, 'w5-text-added');

  // Configure text if possible
  const textProp = page.getByRole('textbox', { name: /^Text$/i }).or(page.getByLabel(/^Text$/i));
  if (await textProp.first().isVisible({ timeout: 2000 }).catch(() => false)) {
    await textProp.first().fill('POD 3 — Incidents Dashboard');
  }

  // Save if enabled
  const save = page.getByRole('button', { name: /^Save$/i }).first();
  for (let i = 0; i < 15; i++) {
    if (await save.isEnabled().catch(() => false)) break;
    await page.waitForTimeout(500);
  }
  if (await save.isEnabled().catch(() => false)) {
    await save.click();
    await page.waitForTimeout(4000);
    console.log('saved home');
  } else {
    console.log('save still disabled');
    await save.click({ force: true }).catch(() => {});
    await page.waitForTimeout(2000);
  }
  await shot(page, 'w6-saved');

  // === Create List variant ===
  await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(7000);
  await dismiss(page);
  await waitLoaded(page);
  await shot(page, 'w7-exp');

  const newVariant = page.getByRole('button', { name: /new variant/i }).first();
  await newVariant.click();
  await page.waitForTimeout(8000);
  await waitLoaded(page);
  await shot(page, 'w8-variant');
  console.log('variant', (await page.locator('body').innerText()).slice(0, 2500));

  // Walk wizard
  for (let step = 0; step < 8; step++) {
    await shot(page, `w9-step-${step}`);
    const text = await page.locator('body').innerText();
    console.log('step', step, text.slice(0, 400).replace(/\s+/g, ' '));

    if (/use template/i.test(text)) {
      // pick first template or list
      const listTpl = page.getByText(/List/i).first();
      if (await listTpl.isVisible({ timeout: 1000 }).catch(() => false)) await listTpl.click().catch(() => {});
      const use = page.getByRole('button', { name: /use template/i });
      if (await use.isVisible({ timeout: 1000 }).catch(() => false)) {
        await use.click();
        await page.waitForTimeout(2500);
        continue;
      }
    }
    for (const label of [/continue/i, /looks good/i, /^create$/i, /^next$/i, /^done$/i]) {
      const btn = page.getByRole('button', { name: label }).first();
      if (await btn.isVisible({ timeout: 800 }).catch(() => false) && (await btn.isEnabled().catch(() => false))) {
        await btn.click();
        await page.waitForTimeout(2500);
        break;
      }
    }
    // stop if we're in editor
    if (page.url().includes('/edit/experience/')) break;
  }
  await shot(page, 'w10-after-variant');

  // Verify
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 'w11-home');
  console.log('HOME', (await page.locator('body').innerText()).slice(0, 2000));

  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 'w12-list');
  console.log('LIST', (await page.locator('body').innerText()).slice(0, 2500));

  // Open from menu and leave browser up
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape');
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(800);
  await page.getByText('POD 3', { exact: true }).click();
  await page.waitForTimeout(8000);
  await shot(page, 'w13-final');
  console.log('FINAL', page.url(), (await page.locator('body').innerText()).slice(0, 2000));

  console.log('Browser open 4 minutes for review');
  await page.waitForTimeout(240000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
