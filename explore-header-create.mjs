import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const SCREEN_DIR = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(SCREEN_DIR, { recursive: true });

function readCreds() {
  const raw = fs.readFileSync(path.join(process.cwd(), 'creds'), 'utf8');
  return {
    user: raw.match(/Username\s*-\s*(.+)/i)[1].trim(),
    pass: raw.match(/Password\s*-\s*(.+)/i)[1].trim(),
  };
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SCREEN_DIR, `${name}.png`) });
  console.log('shot', name);
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false, slowMo: 50 });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(6000);

  await page.goto(`${BASE}/now/builder/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(6000);
  await shot(page, '40-home');

  // Header Create button (top right) often opens menu
  await page.getByRole('button', { name: 'Create' }).first().click();
  await page.waitForTimeout(1500);
  await shot(page, '41-header-create');
  console.log('After header create:', (await page.locator('body').innerText()).slice(0, 2000));

  const menuItems = await page.locator('[role="menuitem"], [role="option"], button, a').allTextContents();
  console.log('Menu-ish:', menuItems.filter((t) => t && t.trim().length < 40).slice(0, 40));

  // Try Experience menu item
  const expItem = page.getByRole('menuitem', { name: /experience/i }).or(page.getByText(/^Experience$/));
  if (await expItem.first().isVisible({ timeout: 3000 }).catch(() => false)) {
    await expItem.first().click();
    await page.waitForTimeout(2000);
  }
  await shot(page, '42-after-menu');
  console.log('Body:', (await page.locator('body').innerText()).slice(0, 2500));

  await page.waitForTimeout(20000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
