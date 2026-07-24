import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const EXP_ID = '8e6681cdc35a8b10ba6476ec0501312c';
const LIST_CFG = '4d4885cdc35a8b10ba6476ec05013199';
const DASH_ID = '594841c1c39a8b10ba6476ec05013131';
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
  return { status: res.status, json };
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SCREEN_DIR, `${name}.png`) });
  console.log('shot', name, page.url());
}

async function login(page, user, pass) {
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(6000);
}

async function wireViaApi(user, pass) {
  // Find Workspace experience category
  const cats = await api(
    user,
    pass,
    'GET',
    '/api/now/table/sys_ux_experience_category?sysparm_query=name=Workspace^ORtitle=Workspace&sysparm_limit=5'
  );
  console.log('categories', JSON.stringify(cats.json).slice(0, 1500));
  const catId = cats.json.result?.[0]?.sys_id;

  if (catId) {
    const m2m = await api(user, pass, 'POST', '/api/now/table/sys_ux_registry_m2m_category', {
      experience_category: catId,
      ux_page_registry: EXP_ID,
      order: 100,
    });
    console.log('m2m', m2m.status, JSON.stringify(m2m.json).slice(0, 1000));
    // try alternate field names
    if (m2m.status >= 400) {
      const m2m2 = await api(user, pass, 'POST', '/api/now/table/sys_ux_registry_m2m_category', {
        category: catId,
        registry: EXP_ID,
        order: 100,
      });
      console.log('m2m2', m2m2.status, JSON.stringify(m2m2.json).slice(0, 1000));
    }
  }

  // Discover m2m table fields from existing
  const existingM2m = await api(
    user,
    pass,
    'GET',
    '/api/now/table/sys_ux_registry_m2m_category?sysparm_limit=1'
  );
  console.log('existing m2m', JSON.stringify(existingM2m.json).slice(0, 1500));

  // Create app config for POD 3
  const cfg = await api(user, pass, 'POST', '/api/now/table/sys_ux_app_config', {
    name: 'POD 3',
    landing_path: 'home',
    active: true,
  });
  console.log('app config', cfg.status, JSON.stringify(cfg.json).slice(0, 1000));
  return cfg.json.result?.sys_id;
}

async function createPagesInUiBuilder(page) {
  await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(8000);
  await shot(page, 'd1-exp');
  const text = await page.locator('body').innerText();
  console.log('exp editor text:', text.slice(0, 2500));

  // Dump aria
  try {
    const aria = await page.locator('body').ariaSnapshot({ timeout: 10000 });
    fs.writeFileSync('aria-exp.txt', aria);
    console.log('aria saved, len', aria.length);
    console.log(aria.slice(0, 3000));
  } catch (e) {
    console.log('aria fail', e.message);
  }

  // Try various ways to create a page
  const createCandidates = [
    page.getByRole('button', { name: /create new page/i }),
    page.getByRole('button', { name: /create page/i }),
    page.getByRole('button', { name: /^\+$/ }),
    page.getByRole('button', { name: /add page/i }),
    page.locator('[aria-label*="Create" i]'),
    page.locator('button:has-text("Create")'),
  ];

  for (const loc of createCandidates) {
    const first = loc.first();
    if (await first.isVisible({ timeout: 1500 }).catch(() => false)) {
      console.log('clicking create candidate');
      await first.click({ force: true });
      await page.waitForTimeout(2000);
      await shot(page, 'd2-create-page');
      break;
    }
  }

  // Template gallery?
  const body2 = await page.locator('body').innerText();
  console.log('after create click:', body2.slice(0, 2000));

  // Prefer "Create from scratch" or Home / Landing / List template
  for (const label of [/from scratch/i, /landing/i, /home/i, /list page/i, /use template/i]) {
    const el = page.getByText(label).first();
    if (await el.isVisible({ timeout: 1500 }).catch(() => false)) {
      console.log('found template option', label);
      await el.click({ force: true });
      await page.waitForTimeout(1500);
      await shot(page, 'd3-template');
      break;
    }
  }

  // Fill page name Home if prompted
  const nameBox = page.getByRole('textbox', { name: /name/i }).first();
  if (await nameBox.isVisible({ timeout: 3000 }).catch(() => false)) {
    await nameBox.fill('Home');
    await shot(page, 'd4-named');
  }

  for (const label of [/^continue$/i, /looks good/i, /^create$/i, /^next$/i]) {
    const btn = page.getByRole('button', { name: label }).first();
    if (await btn.isVisible({ timeout: 1500 }).catch(() => false) && (await btn.isEnabled())) {
      console.log('clicking wizard', label);
      await btn.click();
      await page.waitForTimeout(2000);
      await shot(page, 'd5-wizard');
    }
  }

  await page.waitForTimeout(3000);
  await shot(page, 'd6-after-page');
  console.log('final editor', page.url());
  console.log((await page.locator('body').innerText()).slice(0, 2000));
}

async function configureExperienceClassic(page, user, pass) {
  // Open experience record in classic UI
  await page.goto(`${BASE}/sys_ux_page_registry.do?sys_id=${EXP_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(4000);
  await shot(page, 'e1-registry');

  // Try related list for page properties via URL
  await page.goto(
    `${BASE}/sys_ux_page_property.do?sys_id=-1&sysparm_query=page=${EXP_ID}&sysparm_stack=no`,
    { waitUntil: 'domcontentloaded', timeout: 120000 }
  );
  await page.waitForTimeout(3000);
  await shot(page, 'e2-prop-form');

  // Fill classic form fields if present
  const name = page.locator('#sys_ux_page_property\\.name, input[name="sys_ux_page_property.name"]');
  if (await name.isVisible({ timeout: 3000 }).catch(() => false)) {
    await name.fill('listConfigId');
    const type = page.locator('#sys_ux_page_property\\.type, select[name="sys_ux_page_property.type"]');
    if (await type.isVisible().catch(() => false)) await type.selectOption({ label: 'string' }).catch(() => type.fill('string'));
    const value = page.locator('#sys_ux_page_property\\.value, textarea[name="sys_ux_page_property.value"], input[name="sys_ux_page_property.value"]');
    if (await value.isVisible().catch(() => false)) await value.fill(LIST_CFG);
    const pageRef = page.locator('#sys_display\\.sys_ux_page_property\\.page, input[name="sys_ux_page_property.page"]');
    if (await pageRef.isVisible().catch(() => false)) {
      await pageRef.fill(EXP_ID);
    }
    await shot(page, 'e3-prop-filled');
    const save = page.locator('#sysverb_insert, #sysverb_insert_and_stay, button:has-text("Submit")').first();
    if (await save.isVisible().catch(() => false)) {
      await save.click();
      await page.waitForTimeout(3000);
      await shot(page, 'e4-prop-saved');
    }
  }

  // Category M2M via classic
  const cats = await api(
    user,
    pass,
    'GET',
    '/api/now/table/sys_ux_experience_category?sysparm_query=nameLIKEWorkspace&sysparm_limit=5&sysparm_fields=sys_id,name,title'
  );
  console.log('cats', JSON.stringify(cats.json));
}

async function openWorkspaceWithContent(page) {
  // Open PAR dashboard editor to add a simple viz if possible
  await page.goto(`${BASE}/now/platform-analytics-workspace/dashboards/edit/${DASH_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  }).catch(() => {});
  await page.waitForTimeout(5000);
  await shot(page, 'f1-dash-edit');

  // Workspace home
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(6000);
  await shot(page, 'f2-workspace');
  console.log('workspace text', (await page.locator('body').innerText()).slice(0, 2000));

  // List page common path
  await page.goto(`${BASE}/now/pod-3/list`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(4000);
  await shot(page, 'f3-list');

  // Incidents via list menu param
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2000);

  // Workspaces menu check on main nav
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(4000);
  const ws = page.getByRole('button', { name: /workspaces/i }).or(page.getByText('Workspaces'));
  if (await ws.first().isVisible({ timeout: 3000 }).catch(() => false)) {
    await ws.first().click();
    await page.waitForTimeout(1500);
    await shot(page, 'f4-workspaces-menu');
    const pod = page.getByText('POD 3');
    if (await pod.first().isVisible({ timeout: 3000 }).catch(() => false)) {
      await pod.first().click();
      await page.waitForTimeout(5000);
      await shot(page, 'f5-from-menu');
    }
  }
}

async function main() {
  const { user, pass } = readCreds();
  await wireViaApi(user, pass);

  const browser = await chromium.launch({ headless: false, slowMo: 50, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  try {
    await login(page, user, pass);
    await createPagesInUiBuilder(page);
    await configureExperienceClassic(page, user, pass);
    await openWorkspaceWithContent(page);

    console.log('Keeping browser open 4 minutes');
    await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(240000);
  } catch (e) {
    console.error(e);
    await shot(page, 'error-d');
    process.exitCode = 1;
    await page.waitForTimeout(20000);
  } finally {
    await browser.close();
  }
}

main();
