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

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false, slowMo: 50, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2000);
  await shot(page, '01-login');

  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(8000);
  await shot(page, '02-home');
  console.log('After login URL:', page.url());

  // Collect page title/text snippet
  const title = await page.title();
  console.log('Title:', title);

  // Try UI Builder
  await page.goto(`${BASE}/now/builder/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, '03-uib');
  console.log('UIB URL:', page.url());
  const bodyText = await page.locator('body').innerText().catch(() => '');
  console.log('UIB body snippet:', bodyText.slice(0, 1500));

  // List visible buttons
  const buttons = await page.locator('button').allTextContents().catch(() => []);
  console.log('Buttons:', buttons.filter(Boolean).slice(0, 40));

  // Keep open briefly
  await page.waitForTimeout(15000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
