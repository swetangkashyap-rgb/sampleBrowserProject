import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const SCREEN_DIR = path.join(process.cwd(), 'screenshots');
const WORKSPACE_APP_SHELL = 'c276387cc331101080d6d3658940ddd2';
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
  console.log('shot', name, '|', page.url());
}

async function api(user, pass, method, apiPath, body) {
  const res = await fetch(`${BASE}${apiPath}`, {
    method,
    headers: authHeaders(user, pass),
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function login(page, user, pass) {
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(6000);
}

async function findExperience(user, pass) {
  const { json } = await api(
    user,
    pass,
    'GET',
    '/api/now/table/sys_ux_page_registry?sysparm_query=title=POD 3^ORpath=pod-3&sysparm_limit=5'
  );
  return json.result?.[0] || null;
}

async function createExperienceViaApi(user, pass) {
  // Inspect existing workspace experience for required fields
  const sample = await api(
    user,
    pass,
    'GET',
    `/api/now/table/sys_ux_page_registry?sysparm_query=sys_id=${WORKSPACE_APP_SHELL}^ORpathISNOTEMPTY&sysparm_limit=1&sysparm_fields=sys_id,title,path,name,admin_panel,roles,landing_path,root_macroponent,sys_name`
  );
  console.log('sample registry', JSON.stringify(sample.json).slice(0, 1500));

  // Look up app shell record name
  const shell = await api(
    user,
    pass,
    'GET',
    `/api/now/table/sys_ux_macroponent_policy?sysparm_query=sys_id=${WORKSPACE_APP_SHELL}&sysparm_limit=1`
  );
  console.log('shell policy', shell.status, JSON.stringify(shell.json).slice(0, 500));

  const shellAny = await api(
    user,
    pass,
    'GET',
    `/api/now/table/sys_ux_macroponent?sysparm_query=sys_id=${WORKSPACE_APP_SHELL}&sysparm_limit=1`
  );
  console.log('shell macroponent', shellAny.status, JSON.stringify(shellAny.json).slice(0, 800));

  // Try create experience registry
  const payloads = [
    {
      title: 'POD 3',
      path: 'pod-3',
      landing_path: 'home',
      roles: 'canvas_user',
      root_macroponent: WORKSPACE_APP_SHELL,
    },
    {
      title: 'POD 3',
      name: 'POD 3',
      path: 'pod-3',
      landing_path: 'home',
      roles: 'canvas_user',
    },
  ];

  for (const body of payloads) {
    const created = await api(user, pass, 'POST', '/api/now/table/sys_ux_page_registry', body);
    console.log('create registry', created.status, JSON.stringify(created.json).slice(0, 1500));
    if (created.status === 201 || created.json.result?.sys_id) return created.json.result;
  }
  return null;
}

async function createExperienceViaUi(page) {
  await page.goto(`${BASE}/now/builder/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(5000);
  await page.getByRole('button', { name: 'Create' }).first().click();
  await page.getByText('Create an experience', { exact: true }).waitFor({ timeout: 20000 });
  await shot(page, 'a1-modal');

  await page.getByRole('textbox', { name: 'Name' }).fill('POD 3');

  const appShell = page.getByRole('combobox', { name: 'App shell UI' });
  await appShell.click();
  await appShell.fill('Workspace App Shell');
  await page.waitForTimeout(2000);
  await shot(page, 'a2-appshell');

  // Keyboard select the first/only option (avoids seismic-hoist click interception)
  await appShell.press('ArrowDown');
  await page.waitForTimeout(300);
  await appShell.press('Enter');
  await page.waitForTimeout(800);
  await shot(page, 'a3-shell-selected');

  await page.getByRole('textbox', { name: 'URL path' }).fill('pod-3');
  await shot(page, 'a4-filled');

  const createBtn = page.getByRole('button', { name: 'Cancel' }).locator('xpath=following::button[normalize-space()="Create"][1]');
  // Fallback: last Create button
  const btn = (await createBtn.count()) ? createBtn : page.getByRole('button', { name: 'Create' }).last();
  for (let i = 0; i < 30; i++) {
    if (await page.getByRole('button', { name: 'Create' }).last().isEnabled()) break;
    await page.waitForTimeout(400);
  }
  console.log('enabled?', await page.getByRole('button', { name: 'Create' }).last().isEnabled());
  await page.getByRole('button', { name: 'Create' }).last().click({ force: true });
  await page.waitForTimeout(12000);
  await shot(page, 'a5-created');
  console.log('after create', page.url());
  console.log((await page.locator('body').innerText()).slice(0, 2500));
}

async function configureIncidents(user, pass, exp) {
  // List menu config
  const listCfg = await api(user, pass, 'POST', '/api/now/table/sys_ux_list_menu_config', {
    name: 'POD 3 Lists',
    description: 'Incidents for POD 3 workspace',
  });
  console.log('listCfg', listCfg.status, JSON.stringify(listCfg.json).slice(0, 800));
  const listConfigId = listCfg.json.result?.sys_id;
  if (!listConfigId) return;

  // UX list for incidents - discover fields from existing list
  const existingList = await api(
    user,
    pass,
    'GET',
    '/api/now/table/sys_ux_list?sysparm_query=table=incident&sysparm_limit=1'
  );
  console.log('existing incident list', JSON.stringify(existingList.json).slice(0, 1200));
  const sample = existingList.json.result?.[0] || {};

  const listBody = {
    title: 'All Incidents',
    table: 'incident',
    category: 'Incidents',
  };
  // attach to menu config using whatever field name exists
  for (const key of ['list_config', 'list_menu_config', 'configuration', 'menu_config']) {
    if (sample[key] !== undefined || key === 'list_config') {
      listBody[key === 'list_config' ? 'list_config' : key] = listConfigId;
    }
  }
  // Prefer documented field
  listBody.list_config = listConfigId;

  const list = await api(user, pass, 'POST', '/api/now/table/sys_ux_list', listBody);
  console.log('ux list', list.status, JSON.stringify(list.json).slice(0, 1200));

  // Wire to experience
  const prop = await api(user, pass, 'POST', '/api/now/table/sys_ux_page_property', {
    page: exp.sys_id,
    name: 'listConfigId',
    type: 'string',
    value: listConfigId,
  });
  console.log('page prop', prop.status, JSON.stringify(prop.json).slice(0, 800));

  // Also create a simple homepage route if missing - optional
  return listConfigId;
}

async function createSimpleDashboard(user, pass) {
  // Platform Analytics dashboard table varies; try common ones
  const attempts = [
    ['par_dashboard', { title: 'POD 3 Incidents', description: 'Basic incidents dashboard' }],
    ['pa_dashboards', { name: 'POD 3 Incidents', description: 'Basic incidents dashboard' }],
  ];
  for (const [table, body] of attempts) {
    const res = await api(user, pass, 'POST', `/api/now/table/${table}`, body);
    console.log('dash', table, res.status, JSON.stringify(res.json).slice(0, 600));
    if (res.json.result?.sys_id) return res.json.result;
  }
  return null;
}

async function buildLandingInUiBuilder(page, expSysId) {
  // Open experience in UI Builder
  const url = `${BASE}/now/builder/ui/experience/${expSysId}`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 'b1-experience');
  console.log('experience editor', page.url());
  console.log((await page.locator('body').innerText()).slice(0, 2000));

  // Try create page
  for (const label of [/create page/i, /add page/i, /^create$/i, /new page/i]) {
    const btn = page.getByRole('button', { name: label }).first();
    if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await btn.click();
      await page.waitForTimeout(2000);
      await shot(page, 'b2-create-page');
      break;
    }
  }
}

async function openWorkspace(page) {
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(6000);
  await shot(page, 'c1-workspace');
  console.log('workspace', page.url());
  console.log((await page.locator('body').innerText()).slice(0, 2500));
}

async function main() {
  const { user, pass } = readCreds();

  // First try API
  let exp = await findExperience(user, pass);
  if (!exp) {
    exp = await createExperienceViaApi(user, pass);
  }
  console.log('API exp', exp?.sys_id, exp?.title, exp?.path);

  const browser = await chromium.launch({ headless: false, slowMo: 40, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  try {
    await login(page, user, pass);

    if (!exp) {
      await createExperienceViaUi(page);
      exp = await findExperience(user, pass);
    }

    if (!exp) {
      // one more UI attempt if API path differed
      exp = await findExperience(user, pass);
    }

    console.log('Final exp', exp);
    if (exp?.sys_id) {
      await configureIncidents(user, pass, exp);
      await createSimpleDashboard(user, pass);
      await buildLandingInUiBuilder(page, exp.sys_id);
    } else {
      // UI create path already ran
      exp = await findExperience(user, pass);
      if (exp) {
        await configureIncidents(user, pass, exp);
        await createSimpleDashboard(user, pass);
      }
    }

    await openWorkspace(page);

    // Also show incidents list for the dashboard view
    await page.goto(`${BASE}/incident_list.do?sysparm_query=active=true`, {
      waitUntil: 'domcontentloaded',
      timeout: 120000,
    });
    await page.waitForTimeout(4000);
    await shot(page, 'c2-incidents');

    await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await shot(page, 'c3-final');
    console.log('DONE. Workspace URL: https://dev311475.service-now.com/now/pod-3/home');
    await page.waitForTimeout(300000);
  } catch (e) {
    console.error(e);
    await shot(page, 'error');
    process.exitCode = 1;
    await page.waitForTimeout(20000);
  } finally {
    await browser.close();
  }
}

main();
