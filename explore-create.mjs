import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const SCREEN_DIR = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(SCREEN_DIR, { recursive: true });

function readCreds() {
  const raw = fs.readFileSync(path.join(process.cwd(), 'creds'), 'utf8');
  const user = raw.match(/Username\s*-\s*(.+)/i)?.[1]?.trim();
  const pass = raw.match(/Password\s*-\s*(.+)/i)?.[1]?.trim();
  if (!user || !pass) throw new Error('Could not parse creds file');
  return { user, pass };
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SCREEN_DIR, `${name}.png`), fullPage: false });
  console.log('shot', name, '|', page.url());
}

async function login(page, user, pass) {
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').waitFor({ state: 'visible', timeout: 60000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(6000);
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false, slowMo: 60, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await login(page, user, pass);
  await page.goto(`${BASE}/now/builder/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(6000);
  await shot(page, '10-uib-home');

  // Click Create under Experience card
  const experienceCreate = page.locator('text=Experience').locator('..').getByRole('button', { name: 'Create' }).first();
  // Fallback: first Create in "Create new..." section
  if (await experienceCreate.isVisible({ timeout: 5000 }).catch(() => false)) {
    await experienceCreate.click();
  } else {
    // Try clicking the Experience card create via nearby structure
    await page.locator('button:has-text("Create")').nth(1).click();
  }
  await page.waitForTimeout(4000);
  await shot(page, '11-create-experience');

  const body = await page.locator('body').innerText();
  console.log('Create dialog snippet:\n', body.slice(0, 2500));
  const buttons = await page.locator('button').allTextContents();
  console.log('Buttons:', buttons.filter((b) => b && b.trim()).slice(0, 50));
  const radios = await page.locator('[role="radio"], input[type="radio"]').count();
  console.log('Radios:', radios);
  const labels = await page.locator('label, [role="option"], h1, h2, h3').allTextContents();
  console.log('Labels/headers:', labels.filter((t) => t && t.trim()).slice(0, 60));

  await page.waitForTimeout(20000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
