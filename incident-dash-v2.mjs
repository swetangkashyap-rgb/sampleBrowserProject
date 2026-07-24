import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const EXP = '8e6681cdc35a8b10ba6476ec0501312c';
const SCREEN_DIR = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(SCREEN_DIR, { recursive: true });

function readCreds() {
  const raw = fs.readFileSync('creds', 'utf8');
  return {
    user: raw.match(/Username\s*-\s*(.+)/i)[1].trim(),
    pass: raw.match(/Password\s*-\s*(.+)/i)[1].trim(),
  };
}

async function shot(page, n) {
  await page.screenshot({ path: path.join(SCREEN_DIR, `idv2-${n}.png`), fullPage: true });
  console.log('shot', n);
}

async function login(page, user, pass) {
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(6000);
}

async function dismissNoise(page) {
  const closeDialog = page.getByRole('button', { name: /close dialog/i });
  if (await closeDialog.isVisible().catch(() => false)) await closeDialog.click().catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(400);
  const yes = page.getByRole('button', { name: /^Yes$/i });
  if (await yes.isVisible().catch(() => false)) await yes.click().catch(() => {});
}

async function openGallery(page) {
  await page.goto(`${BASE}/now/builder/ui/experience/${EXP}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(8000);
  await dismissNoise(page);
  await shot(page, 'b0');

  await page.getByRole('button', { name: /create new page/i }).first().click({ force: true });
  await page.getByText(/First, select a template/i).first().waitFor({ state: 'visible', timeout: 120000 });
  await page.waitForTimeout(4000);
  await shot(page, 'b1');
}

async function pickIncidentDashboard(page) {
  // Do NOT search — search returns no results for this template name.
  // Scroll the gallery and click by visible preview text.
  const markers = [
    page.getByText('Incident Dashboard Template', { exact: false }),
    page.getByText(/Number of open incidents/i),
    page.getByText(/KPI DETAILS/i),
  ];

  let found = null;
  for (const loc of markers) {
    const el = loc.first();
    if (await el.isVisible().catch(() => false)) {
      found = el;
      break;
    }
  }

  if (!found) {
    // Scroll page content area
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(1000);
    for (const loc of markers) {
      const el = loc.first();
      if (await el.isVisible().catch(() => false)) {
        found = el;
        break;
      }
    }
  }

  if (!found) {
    // Fallback: click approximate bottom-left card coords from screenshots
    console.log('using coordinate click for bottom-left card');
    await page.mouse.click(280, 720);
    await page.waitForTimeout(800);
  } else {
    console.log('hovering template marker');
    await found.scrollIntoViewIfNeeded().catch(() => {});
    await found.hover();
    await page.waitForTimeout(700);
    await found.click({ force: true });
    await page.waitForTimeout(700);
  }
  await shot(page, 'b2');

  // Ensure Use template is for the hovered incident card:
  // move mouse to bottom-left card center then click Use template
  await page.mouse.move(280, 680);
  await page.waitForTimeout(600);
  await shot(page, 'b2b');

  const use = page.getByRole('button', { name: /use template/i }).first();
  await use.waitFor({ state: 'visible', timeout: 10000 });
  await use.click({ force: true });
  await page.waitForTimeout(5000);
  await shot(page, 'b3');
}

async function fillDetails(page) {
  // Wait for name field — if we picked wrong template, still rename to Home/home
  const nameBox = page.getByRole('textbox', { name: /^name$/i }).first();
  await nameBox.waitFor({ state: 'visible', timeout: 45000 });
  await nameBox.fill('Home');

  const urlBox = page.getByRole('textbox', { name: /url path/i }).first();
  if (await urlBox.isVisible().catch(() => false)) {
    await urlBox.fill('home');
  }

  // Verify we didn't land on standard-record path
  const urlVal = await urlBox.inputValue().catch(() => '');
  console.log('after fill name=Home url=', urlVal);
  if (/standard/i.test(urlVal)) {
    await urlBox.fill('home');
    console.log('forced url to home');
  }

  const landing = page.getByRole('checkbox', { name: /landing/i });
  if (await landing.isVisible().catch(() => false)) {
    await landing.check({ force: true }).catch(() => {});
  }
  await shot(page, 'b4');
}

async function walkWizard(page) {
  for (let i = 0; i < 12; i++) {
    await shot(page, `wiz-${i}`);
    console.log('wiz', i, page.url());

    if (/\/edit\/experience\//i.test(page.url())) return 'editor';

    let clicked = false;
    for (const label of [/^continue$/i, /looks good/i, /^create$/i, /^next$/i, /^done$/i, /open page/i]) {
      const btn = page.getByRole('button', { name: label }).first();
      if (await btn.isVisible().catch(() => false) && !(await btn.isDisabled().catch(() => true))) {
        console.log('click', String(label));
        await btn.click({ force: true });
        await page.waitForTimeout(4500);
        clicked = true;
        break;
      }
    }
    if (!clicked) break;
  }
  return 'done';
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.setDefaultTimeout(90000);

  await login(page, user, pass);
  await openGallery(page);
  await pickIncidentDashboard(page);
  await fillDetails(page);
  console.log('wizard result', await walkWizard(page));
  await shot(page, 'b5');

  await page.goto(`${BASE}/now/builder/ui/experience/${EXP}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(8000);
  await dismissNoise(page);
  await shot(page, 'b6');
  const hasHome = await page.getByText(/^Home$/i).first().isVisible().catch(() => false);
  const noPages = await page.getByText(/no pages in this experience/i).first().isVisible().catch(() => false);
  console.log({ hasHome, noPages });

  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(15000);
  await shot(page, 'runtime');
  console.log({
    notFound: await page.getByText(/page not found/i).first().isVisible().catch(() => false),
    incidents: await page.getByText(/open incidents|incident/i).first().isVisible().catch(() => false),
  });

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
