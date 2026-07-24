import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const EXP_ID = '8e6681cdc35a8b10ba6476ec0501312c';
const HOME_ROUTE = '4cba4d09c39a8b10ba6476ec050131c9';
const HOME_SCREEN = 'ccba4d09c39a8b10ba6476ec050131bc';
const HOME_MP = '7baa4d09c39a8b10ba6476ec05013172';
const LIST_ID = '094801c1c39a8b10ba6476ec050131f2';
const LIST_ROUTE = 'd0ba8d09c39a8b10ba6476ec05013110';
const CFG = '87b98185c39a8b10ba6476ec0501317d';
const SCREEN_DIR = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(SCREEN_DIR, { recursive: true });

function readCreds() {
  const raw = fs.readFileSync('creds', 'utf8');
  return {
    user: raw.match(/Username\s*-\s*(.+)/i)[1].trim(),
    pass: raw.match(/Password\s*-\s*(.+)/i)[1].trim(),
  };
}

function authHeaders(user, pass) {
  return {
    Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SCREEN_DIR, `${name}.png`) });
  console.log('shot', name);
}

async function api(user, pass, method, apiPath, body) {
  const res = await fetch(`${BASE}${apiPath}`, {
    method,
    headers: authHeaders(user, pass),
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  console.log(method, apiPath.split('?')[0], res.status);
  return { status: res.status, json };
}

async function dismiss(page) {
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  if (await page.getByRole('button', { name: /^Yes$/i }).isVisible({ timeout: 400 }).catch(() => false)) {
    await page.getByRole('button', { name: /^Yes$/i }).click().catch(() => {});
  }
  if (await page.getByRole('button', { name: /close dialog/i }).isVisible({ timeout: 400 }).catch(() => false)) {
    await page.getByRole('button', { name: /close dialog/i }).click().catch(() => {});
  }
}

async function waitNotLoading(page, maxSec = 30) {
  for (let i = 0; i < maxSec; i++) {
    const t = await page.locator('body').innerText().catch(() => '');
    if (!/Loading\.\.\./i.test(t)) return;
    await page.waitForTimeout(1000);
  }
}

async function prepareApi(user, pass) {
  // Clear bad guided-setup composition
  await api(user, pass, 'PATCH', `/api/now/table/sys_ux_macroponent/${HOME_MP}`, {
    composition: '[]',
    layout: '',
    props: '',
  });

  // Ensure list route name is lowercase 'list' like working examples
  await api(user, pass, 'PATCH', `/api/now/table/sys_ux_app_route/${LIST_ROUTE}`, {
    name: 'list',
  });

  // Ensure list screen still exists and active
  const screens = await api(
    user,
    pass,
    'GET',
    '/api/now/table/sys_ux_screen?sysparm_query=screen_type=10ba4d09c39a8b10ba6476ec050131e2&sysparm_limit=5'
  );
  console.log('list screens', JSON.stringify(screens.json.result?.map((s) => ({ id: s.sys_id, mp: s.macroponent, active: s.active }))));
}

async function buildHome(page) {
  await page.goto(
    `${BASE}/now/builder/ui/edit/experience/${EXP_ID}/${HOME_ROUTE}/${HOME_SCREEN}`,
    { waitUntil: 'domcontentloaded', timeout: 120000 }
  );
  await page.waitForTimeout(8000);
  await dismiss(page);
  await waitNotLoading(page);
  await shot(page, 'y1-home-editor');
  console.log('editor text', (await page.locator('body').innerText()).slice(0, 1200));

  // Add content -> Single column
  let add = page.getByRole('button', { name: /add content/i }).first();
  if (!(await add.isVisible({ timeout: 3000 }).catch(() => false))) {
    add = page.locator('text=Add content').first();
  }
  await add.click({ force: true });
  await page.waitForTimeout(2000);
  await shot(page, 'y2-add-modal');

  const single = page.getByText('Single column', { exact: true });
  if (await single.isVisible({ timeout: 8000 }).catch(() => false)) {
    await single.click();
    await page.waitForTimeout(3000);
    console.log('added single column');
  } else {
    console.log('Single column not visible');
    await shot(page, 'y2b-no-layout');
  }
  await shot(page, 'y3-layout');

  // Add heading / stylized text
  add = page.getByRole('button', { name: /add content/i }).first();
  await add.click({ force: true }).catch(() => {});
  await page.waitForTimeout(1500);

  // Click Components tab if present
  const compTab = page.getByRole('tab', { name: /components/i }).or(page.getByText(/^Components$/));
  if (await compTab.first().isVisible({ timeout: 2000 }).catch(() => false)) {
    await compTab.first().click();
    await page.waitForTimeout(800);
  }

  const search = page.locator('sn-uitbk-commons-search-box').first();
  if (await search.isVisible({ timeout: 3000 }).catch(() => false)) {
    await search.click({ force: true });
    await page.keyboard.type('Stylized Text', { delay: 35 });
    await page.waitForTimeout(1500);
    await shot(page, 'y4-search');
    const item = page.getByText('Stylized Text', { exact: true }).first();
    if (await item.isVisible({ timeout: 3000 }).catch(() => false)) {
      await item.click();
      await page.waitForTimeout(2000);
      await page.getByRole('button', { name: /^Cancel$/i }).click().catch(() => {});
      await page.waitForTimeout(1000);
      console.log('added Stylized Text');
    }
  }

  // Add List component for incidents
  await page.getByRole('button', { name: /add content/i }).first().click({ force: true }).catch(() => {});
  await page.waitForTimeout(1200);
  if (await search.isVisible({ timeout: 2000 }).catch(() => false)) {
    await search.click({ force: true });
    await page.keyboard.press('Control+A');
    await page.keyboard.type('List', { delay: 35 });
    await page.waitForTimeout(1500);
    await shot(page, 'y5-list-search');
    // Prefer "List - Record" or "Simple List" or first List
    for (const name of ['List - Record', 'Simple List', 'Record List', 'List']) {
      const it = page.getByText(name, { exact: true }).first();
      if (await it.isVisible({ timeout: 1000 }).catch(() => false)) {
        await it.click();
        await page.waitForTimeout(2500);
        await page.getByRole('button', { name: /^Cancel$/i }).click().catch(() => {});
        console.log('added component', name);
        break;
      }
    }
  }
  await shot(page, 'y6-components');

  // Save
  const save = page.getByRole('button', { name: /^Save$/i }).first();
  for (let i = 0; i < 20; i++) {
    if (await save.isEnabled().catch(() => false)) {
      await save.click();
      await page.waitForTimeout(5000);
      console.log('SAVED');
      break;
    }
    await page.waitForTimeout(500);
  }
  await shot(page, 'y7-saved');
}

async function createListVariant(page) {
  await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(7000);
  await dismiss(page);
  await waitNotLoading(page);
  await shot(page, 'y8-exp');
  console.log('exp', (await page.locator('body').innerText()).slice(0, 1500));

  // If list already has variants, skip
  const body = await page.locator('body').innerText();
  if (/List[\s\S]{0,80}Default/i.test(body) && !/No Variants/i.test(body)) {
    console.log('List may already have variant');
  }

  const btn = page.getByRole('button', { name: /new variant/i }).first();
  if (!(await btn.isVisible({ timeout: 5000 }).catch(() => false))) {
    console.log('No New variant button');
    return;
  }
  await btn.click();
  await page.waitForTimeout(10000);
  await waitNotLoading(page, 40);
  await shot(page, 'y9-variant');
  console.log('variant body', (await page.locator('body').innerText()).slice(0, 2000));

  // Template selection / wizard
  for (let i = 0; i < 10; i++) {
    await shot(page, `y9s${i}`);
    const t = await page.locator('body').innerText();
    if (/use template/i.test(t)) {
      // click List-related template card if any
      const cards = page.locator('text=/list/i');
      if (await cards.first().isVisible({ timeout: 1000 }).catch(() => false)) {
        await cards.first().click().catch(() => {});
      }
      const use = page.getByRole('button', { name: /use template/i });
      if (await use.isEnabled().catch(() => false)) {
        await use.click();
        await page.waitForTimeout(3000);
        continue;
      }
    }
    let clicked = false;
    for (const label of [/continue/i, /looks good/i, /^create$/i, /^next$/i]) {
      const b = page.getByRole('button', { name: label }).first();
      if (await b.isVisible({ timeout: 600 }).catch(() => false) && (await b.isEnabled().catch(() => false))) {
        await b.click();
        await page.waitForTimeout(2500);
        clicked = true;
        break;
      }
    }
    if (page.url().includes('/edit/experience/')) {
      console.log('in editor after variant');
      const save = page.getByRole('button', { name: /^Save$/i }).first();
      if (await save.isEnabled().catch(() => false)) await save.click().catch(() => {});
      break;
    }
    if (!clicked) break;
  }
  await shot(page, 'y10-variant-done');
}

async function flushCache(page) {
  await page.goto(`${BASE}/nav_to.do?uri=sys.scripts.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(3000);
  const frame = page.frame({ name: 'gsft_main' }) || page;
  await frame.locator('textarea#script, textarea').first().fill('gs.cacheFlush(); gs.info("flushed");');
  await frame.locator('input[value="Run script"]').click();
  await page.waitForTimeout(4000);
}

async function verify(page) {
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(10000);
  await shot(page, 'y11-home');
  console.log('HOME url', page.url());
  console.log('HOME text', (await page.locator('body').innerText()).slice(0, 2500));

  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(10000);
  await shot(page, 'y12-list');
  console.log('LIST url', page.url());
  console.log('LIST text', (await page.locator('body').innerText()).slice(0, 3000));

  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape');
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(1000);
  await shot(page, 'y13-menu');
  await page.getByText('POD 3', { exact: true }).click();
  await page.waitForTimeout(10000);
  await shot(page, 'y14-opened');
  console.log('OPENED', page.url(), (await page.locator('body').innerText()).slice(0, 2500));
}

async function main() {
  const { user, pass } = readCreds();
  await prepareApi(user, pass);

  const browser = await chromium.launch({ headless: false, slowMo: 45, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);

  await buildHome(page);
  await createListVariant(page);
  await flushCache(page);
  await verify(page);

  console.log('\nDone. Browser stays open 4 minutes.');
  console.log('Home: ' + BASE + '/now/pod-3/home');
  console.log('List: ' + BASE + '/now/pod-3/list/' + LIST_ID);
  await page.waitForTimeout(240000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
