import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const HOME_MP = '7baa4d09c39a8b10ba6476ec05013172';
const LIST_ID = '094801c1c39a8b10ba6476ec050131f2';
const EXP_ID = '8e6681cdc35a8b10ba6476ec0501312c';
const HOME_ROUTE = '4cba4d09c39a8b10ba6476ec050131c9';
const HOME_SCREEN = 'ccba4d09c39a8b10ba6476ec050131bc';
const SCREEN_DIR = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(SCREEN_DIR, { recursive: true });

function readCreds() {
  const raw = fs.readFileSync('creds', 'utf8');
  return {
    user: raw.match(/Username\s*-\s*(.+)/i)[1].trim(),
    pass: raw.match(/Password\s*-\s*(.+)/i)[1].trim(),
  };
}

function headers(user, pass) {
  return {
    Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SCREEN_DIR, `${name}.png`) });
  console.log('shot', name, page.url());
}

async function findAndCopyHomeComposition(user, pass) {
  const h = headers(user, pass);
  // Find any page macroponent with non-empty composition used by a home route
  const routes = await (
    await fetch(
      `${BASE}/api/now/table/sys_ux_app_route?sysparm_query=route_type=home^name=Home&sysparm_limit=20&sysparm_fields=sys_id,app_config,screen_type,name`,
      { headers: h }
    )
  ).json();

  for (const route of routes.result || []) {
    const st = route.screen_type?.value;
    if (!st) continue;
    const screens = await (
      await fetch(
        `${BASE}/api/now/table/sys_ux_screen?sysparm_query=screen_type=${st}^active=true&sysparm_limit=3&sysparm_fields=sys_id,macroponent,name`,
        { headers: h }
      )
    ).json();
    for (const sc of screens.result || []) {
      const mpId = sc.macroponent?.value;
      if (!mpId) continue;
      const mp = await (
        await fetch(`${BASE}/api/now/table/sys_ux_macroponent/${mpId}`, { headers: h })
      ).json();
      const composition = mp.result?.composition || '';
      if (composition.length > 200 && composition.length < 100000) {
        console.log('Using home composition from', mp.result.name, 'len', composition.length);
        const patch = await fetch(`${BASE}/api/now/table/sys_ux_macroponent/${HOME_MP}`, {
          method: 'PATCH',
          headers: h,
          body: JSON.stringify({
            composition,
            layout: mp.result.layout || '',
            props: mp.result.props || '',
          }),
        });
        console.log('home patch', patch.status);
        return true;
      }
    }
  }
  console.log('No suitable home composition found');
  return false;
}

async function dismiss(page) {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const yes = page.getByRole('button', { name: /^Yes$/i });
  if (await yes.isVisible({ timeout: 500 }).catch(() => false)) await yes.click().catch(() => {});
}

async function buildHomeInUiBuilder(page) {
  await page.goto(
    `${BASE}/now/builder/ui/edit/experience/${EXP_ID}/${HOME_ROUTE}/${HOME_SCREEN}`,
    { waitUntil: 'domcontentloaded', timeout: 120000 }
  );
  await page.waitForTimeout(10000);
  await dismiss(page);

  // Wait until not loading
  for (let i = 0; i < 20; i++) {
    const t = await page.locator('body').innerText();
    if (!t.includes('Loading...')) break;
    await page.waitForTimeout(1000);
  }
  await shot(page, 'x1-editor');

  // Add single column if empty
  const add = page.getByRole('button', { name: /add content/i }).first();
  if (await add.isVisible({ timeout: 5000 }).catch(() => false)) {
    await add.click();
    await page.waitForTimeout(2000);
    await shot(page, 'x2-add');
    const single = page.getByText('Single column', { exact: true });
    if (await single.isVisible({ timeout: 5000 }).catch(() => false)) {
      await single.click();
      await page.waitForTimeout(3000);
      await shot(page, 'x3-layout');
    }
  }

  // Add stylized text
  if (await add.isVisible({ timeout: 2000 }).catch(() => false)) {
    await add.click();
    await page.waitForTimeout(1500);
    const tab = page.getByText('Components', { exact: true }).first();
    if (await tab.isVisible({ timeout: 2000 }).catch(() => false)) await tab.click();
    const search = page.locator('sn-uitbk-commons-search-box').first();
    if (await search.isVisible({ timeout: 2000 }).catch(() => false)) {
      await search.click({ force: true });
      await page.keyboard.type('Heading', { delay: 40 });
      await page.waitForTimeout(1200);
      const heading = page.getByText('Heading', { exact: true }).first();
      if (await heading.isVisible({ timeout: 2000 }).catch(() => false)) {
        await heading.click();
        await page.waitForTimeout(2000);
        await page.getByRole('button', { name: /cancel/i }).click().catch(() => {});
      }
    }
  }

  const save = page.getByRole('button', { name: /^Save$/i }).first();
  for (let i = 0; i < 10; i++) {
    if (await save.isEnabled().catch(() => false)) {
      await save.click();
      await page.waitForTimeout(4000);
      console.log('Home saved');
      break;
    }
    await page.waitForTimeout(500);
  }
  await shot(page, 'x4-saved');
}

async function main() {
  const { user, pass } = readCreds();
  await findAndCopyHomeComposition(user, pass);

  const browser = await chromium.launch({ headless: false, slowMo: 40, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);

  // Try UI Builder home build as backup
  try {
    await buildHomeInUiBuilder(page);
  } catch (e) {
    console.log('UI Builder home build issue:', e.message);
  }

  // Verify list
  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(10000);
  await shot(page, 'x5-list');
  console.log('LIST', (await page.locator('body').innerText()).slice(0, 3000));

  // Verify home
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(10000);
  await shot(page, 'x6-home');
  console.log('HOME', (await page.locator('body').innerText()).slice(0, 3000));

  // Open from Workspaces menu
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(3000);
  await page.keyboard.press('Escape');
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(1000);
  await shot(page, 'x7-menu');
  await page.getByText('POD 3', { exact: true }).click();
  await page.waitForTimeout(10000);
  await shot(page, 'x8-from-menu');
  console.log('FROM MENU', page.url(), (await page.locator('body').innerText()).slice(0, 2500));

  // If list works, navigate there from within workspace if possible
  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(5000);
  await shot(page, 'x9-final-list');

  console.log('Keeping browser open 5 minutes for review');
  console.log('Workspace: https://dev311475.service-now.com/now/pod-3/home');
  console.log('Incidents: https://dev311475.service-now.com/now/pod-3/list/' + LIST_ID);
  await page.waitForTimeout(300000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
