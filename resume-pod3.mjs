import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const LIST_ID = '094801c1c39a8b10ba6476ec050131f2';
const EXP_ID = '8e6681cdc35a8b10ba6476ec0501312c';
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
  const browser = await chromium.launch({ headless: false, slowMo: 40, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(6000);
  await shot(page, 'resume-01-login');

  // Open POD 3 home
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 'resume-02-home');
  console.log('HOME', page.url());
  console.log((await page.locator('body').innerText()).slice(0, 2500));

  // Open incidents list in workspace
  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 'resume-03-list');
  console.log('LIST', page.url());
  console.log((await page.locator('body').innerText()).slice(0, 2500));

  // Workspaces menu
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(3000);
  await page.keyboard.press('Escape');
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(1200);
  await shot(page, 'resume-04-menu');
  await page.getByText('POD 3', { exact: true }).click();
  await page.waitForTimeout(8000);
  await shot(page, 'resume-05-from-menu');
  console.log('FROM MENU', page.url());
  console.log((await page.locator('body').innerText()).slice(0, 2000));

  // If home is empty, open UI Builder home editor to add simple content
  const homeText = await page.locator('body').innerText();
  if (/404|could not be found/i.test(homeText) || homeText.trim().length < 40) {
    console.log('Workspace still empty/404 — opening UI Builder to finish home page');
    await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
      waitUntil: 'domcontentloaded',
      timeout: 120000,
    });
    await page.waitForTimeout(6000);
    await shot(page, 'resume-06-uib');
    console.log('UIB', (await page.locator('body').innerText()).slice(0, 2000));
  }

  // Also show classic incidents as dashboard companion if list works
  await page.goto(`${BASE}/incident_list.do?sysparm_query=active%3Dtrue`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(4000);
  await shot(page, 'resume-07-incidents');

  // End on workspace home
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(5000);
  await shot(page, 'resume-08-final');
  console.log('FINAL', page.url(), (await page.locator('body').innerText()).slice(0, 2000));

  console.log('Browser staying open 4 minutes for review');
  await page.waitForTimeout(240000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
