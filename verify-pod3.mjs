import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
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
  console.log('shot', name, page.url());
}

async function main() {
  const { user, pass } = readCreds();
  const auth = Buffer.from(`${user}:${pass}`).toString('base64');
  const h = {
    Authorization: `Basic ${auth}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  // Ensure route name is home (lowercase) matching landing_path
  await fetch(`${BASE}/api/now/table/sys_ux_app_route/4cba4d09c39a8b10ba6476ec050131c9`, {
    method: 'PATCH',
    headers: h,
    body: JSON.stringify({ name: 'home' }),
  });

  const browser = await chromium.launch({ headless: false, slowMo: 30, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);

  // Cache flush via background script (quick)
  await page.goto(`${BASE}/nav_to.do?uri=sys.scripts.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(3000);
  const target = page.frame({ name: 'gsft_main' }) || page;
  await target.locator('textarea#script, textarea').first().fill('gs.cacheFlush(); gs.info("flushed");');
  await target.locator('input[value="Run script"]').click();
  await page.waitForTimeout(3000);

  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 'u1-home');
  const homeText = await page.locator('body').innerText();
  console.log('HOME', page.url(), homeText.slice(0, 2000));
  console.log('html len', (await page.content()).length);

  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 'u2-list');
  console.log('LIST', page.url(), (await page.locator('body').innerText()).slice(0, 2500));

  // Workspaces menu
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape');
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(1000);
  await shot(page, 'u3-menu');
  await page.getByText('POD 3', { exact: true }).click();
  await page.waitForTimeout(8000);
  await shot(page, 'u4-opened');
  console.log('OPENED', page.url(), (await page.locator('body').innerText()).slice(0, 2000));

  // If home works, try to open list from within workspace or show incidents
  if (!/404/.test(homeText)) {
    console.log('Workspace home loaded successfully');
  }

  console.log('Keeping browser open 4 minutes');
  await page.waitForTimeout(240000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
