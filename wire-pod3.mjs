import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const EXP_ID = '8e6681cdc35a8b10ba6476ec0501312c';
const LIST_CFG = '4d4885cdc35a8b10ba6476ec05013199';
const APP_CFG = '87b98185c39a8b10ba6476ec0501317d';
const DASH_ID = '594841c1c39a8b10ba6476ec05013131';
const SHELL = 'c276387cc331101080d6d3658940ddd2';
const EXISTING_PROP = 'de7645cdc35a8b10ba6476ec050131b3';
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

async function api(user, pass, method, apiPath, body) {
  const res = await fetch(`${BASE}${apiPath}`, {
    method,
    headers: headers(user, pass),
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  console.log(method, apiPath.split('?')[0], res.status, JSON.stringify(json).slice(0, 900));
  return { status: res.status, json };
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SCREEN_DIR, `${name}.png`) });
  console.log('shot', name);
}

async function setupMetadata(user, pass) {
  // Point experience admin panel at our app config (required like SOW)
  await api(user, pass, 'PATCH', `/api/now/table/sys_ux_page_registry/${EXP_ID}`, {
    admin_panel: APP_CFG,
    admin_panel_table: 'sys_ux_app_config',
  });

  // Update listConfigId to our incidents list config
  await api(user, pass, 'PATCH', `/api/now/table/sys_ux_page_property/${EXISTING_PROP}`, {
    value: LIST_CFG,
  });

  // Inspect SOW home screen type + screen to clone structure
  const sowRoute = await api(
    user,
    pass,
    'GET',
    '/api/now/table/sys_ux_app_route/e014fd3a0b1001106237818393673a97'
  );
  const screenTypeId = sowRoute.json.result?.screen_type?.value;
  const sowScreenType = await api(user, pass, 'GET', `/api/now/table/sys_ux_screen_type/${screenTypeId}`);
  console.log('sow screen type keys', Object.keys(sowScreenType.json.result || {}));

  // Create screen type for Home
  const st = await api(user, pass, 'POST', '/api/now/table/sys_ux_screen_type', {
    name: 'POD 3 Home',
  });
  const stId = st.json.result?.sys_id;

  // Create macroponent for landing page content
  const mp = await api(user, pass, 'POST', '/api/now/table/sys_ux_macroponent', {
    name: 'POD 3 Home Page',
    category: 'page',
  });
  const mpId = mp.json.result?.sys_id;

  // Create screen
  let screenId = null;
  if (stId && mpId) {
    const screen = await api(user, pass, 'POST', '/api/now/table/sys_ux_screen', {
      name: 'Default',
      screen_type: stId,
      macroponent: mpId,
      active: true,
    });
    screenId = screen.json.result?.sys_id;
  }

  // Create home app route
  if (stId) {
    await api(user, pass, 'POST', '/api/now/table/sys_ux_app_route', {
      name: 'Home',
      route_type: 'home',
      app_config: APP_CFG,
      screen_type: stId,
      parent_macroponent: SHELL,
      order: 0,
    });
  }

  // Also create a list route
  const stList = await api(user, pass, 'POST', '/api/now/table/sys_ux_screen_type', {
    name: 'POD 3 List',
  });
  const stListId = stList.json.result?.sys_id;
  if (stListId) {
    await api(user, pass, 'POST', '/api/now/table/sys_ux_app_route', {
      name: 'List',
      route_type: 'list',
      app_config: APP_CFG,
      screen_type: stListId,
      parent_macroponent: SHELL,
      order: 100,
      fields: 'listId',
      optional_parameters: 'listId',
    });
  }

  // Link dashboard to experience / app config
  await api(user, pass, 'PATCH', `/api/now/table/par_dashboard/${DASH_ID}`, {
    name: 'POD 3 Incidents Dashboard',
    experience: EXP_ID,
    sys_ux_app_config: APP_CFG,
  });

  // Ensure list has columns
  await api(user, pass, 'PATCH', '/api/now/table/sys_ux_list/094801c1c39a8b10ba6476ec050131f2', {
    columns: 'number,short_description,priority,state,assigned_to,opened_at,caller_id',
    condition: 'active=true',
    category: 'Incidents',
  });

  return { stId, mpId, screenId };
}

async function createHomeViaUiBuilder(page) {
  await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
    waitUntil: 'networkidle',
    timeout: 180000,
  }).catch(async () => {
    await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
      waitUntil: 'domcontentloaded',
      timeout: 120000,
    });
  });
  await page.waitForTimeout(10000);
  await shot(page, 'g1-exp');
  console.log('exp aria/text', (await page.locator('body').innerText()).slice(0, 2500));
  try {
    fs.writeFileSync('aria-exp2.txt', await page.locator('body').ariaSnapshot());
  } catch {}

  // Experience settings / pages
  const settings = page.getByRole('button', { name: /settings|view experience settings/i }).first();
  if (await settings.isVisible({ timeout: 3000 }).catch(() => false)) {
    await settings.click();
    await page.waitForTimeout(2000);
    await shot(page, 'g2-settings');
  }
}

async function verifyInBrowser(page) {
  // Workspaces menu
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(4000);
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(1500);
  await shot(page, 'g3-ws-menu');
  const pod = page.getByRole('menuitem', { name: /POD 3/i }).or(page.getByText('POD 3'));
  if (await pod.first().isVisible({ timeout: 3000 }).catch(() => false)) {
    await pod.first().click();
    await page.waitForTimeout(6000);
    await shot(page, 'g4-pod3');
  } else {
    console.log('POD 3 not in menu yet, opening direct URL');
    await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(6000);
    await shot(page, 'g4-pod3-direct');
  }
  console.log('workspace body', (await page.locator('body').innerText()).slice(0, 2500));

  // Open incidents list inside workspace if list chrome exists
  await page.goto(`${BASE}/now/pod-3/list/params/list-id/094801c1c39a8b10ba6476ec050131f2`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(5000);
  await shot(page, 'g5-incidents-list');
  console.log('list body', (await page.locator('body').innerText()).slice(0, 2000));

  // Dashboard
  await page.goto(`${BASE}/now/platform-analytics-workspace/dashboards/params/edit/dashboard/${DASH_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  }).catch(() => null);
  await page.waitForTimeout(4000);
  await shot(page, 'g6-dash');

  // Simple homepage dashboard: open shared admin style via report_home or pa
  await page.goto(
    `${BASE}/$pa_dashboard.do?sysparm_dashboard=${DASH_ID}`,
    { waitUntil: 'domcontentloaded', timeout: 60000 }
  ).catch(() => null);
  await page.waitForTimeout(3000);
  await shot(page, 'g7-pa');
}

async function main() {
  const { user, pass } = readCreds();
  await setupMetadata(user, pass);

  const browser = await chromium.launch({ headless: false, slowMo: 40, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(6000);

  try {
    await createHomeViaUiBuilder(page);
    await verifyInBrowser(page);
    console.log('DONE — browser open 3 min. https://dev311475.service-now.com/now/pod-3/home');
    await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(180000);
  } catch (e) {
    console.error(e);
    await shot(page, 'error-g');
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main();
