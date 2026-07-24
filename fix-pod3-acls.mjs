import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const LIST_ID = '094801c1c39a8b10ba6476ec050131f2';
const UX_ROUTE_TYPE = 'b9eb8a1b873303002941b53046cb1234';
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
  console.log('shot', name);
}

const SCRIPT = `
try { GlideSecurityManager.get().enableElevatedRole('security_admin'); gs.info('elevated'); } catch(e) { gs.info('elevate: '+e); }

function ensureAcl(name) {
  var gr = new GlideRecord('sys_security_acl');
  gr.addQuery('name', name);
  gr.query();
  if (gr.next()) {
    gs.info('exists ' + name + ' ' + gr.getUniqueValue());
    return gr.getUniqueValue();
  }
  gr.initialize();
  gr.setValue('name', name);
  gr.setValue('type', '${UX_ROUTE_TYPE}');
  gr.setValue('operation', 'read');
  gr.setValue('active', true);
  gr.setValue('admin_overrides', true);
  gr.setValue('decision_type', 'allow');
  gr.setValue('description', 'POD 3 ' + name);
  var id = gr.insert();
  gs.info('inserted ' + name + '=' + id + ' err=' + gr.getLastErrorMessage());
  return id;
}

function ensureRole(aclId, roleName) {
  if (!aclId) return;
  var role = new GlideRecord('sys_user_role');
  if (!role.get('name', roleName)) return;
  var ar = new GlideRecord('sys_security_acl_role');
  ar.addQuery('sys_security_acl', aclId);
  ar.addQuery('sys_user_role', role.getUniqueValue());
  ar.query();
  if (ar.next()) { gs.info('has role ' + roleName + ' on ' + aclId); return; }
  ar.initialize();
  ar.sys_security_acl = aclId;
  ar.sys_user_role = role.getUniqueValue();
  gs.info('add role ' + roleName + '=' + ar.insert());
}

var names = ['now.pod-3.*', 'now.pod-3.home', 'now.pod-3.list'];
for (var i = 0; i < names.length; i++) {
  var id = ensureAcl(names[i]);
  ensureRole(id, 'admin');
  ensureRole(id, 'canvas_user');
}

// fix local_or_existing on wildcard acl
var wild = new GlideRecord('sys_security_acl');
if (wild.get('name', 'now.pod-3.*')) {
  wild.local_or_existing = '';
  wild.update();
  gs.info('cleared local_or_existing');
}

gs.cacheFlush();
gs.info('DONE_ALL_ACLS');
`;

async function elevate(page) {
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape');
  await page.mouse.click(1410, 28);
  await page.waitForTimeout(800);
  await page.getByText('Elevate role', { exact: true }).click();
  await page.waitForTimeout(1500);
  const secBox = page.getByRole('checkbox', { name: /security_admin/i });
  await secBox.waitFor({ state: 'visible', timeout: 10000 });
  await secBox.click({ force: true });
  await page.evaluate(() => {
    const cb = document.querySelector('input.now-checkbox-input');
    if (cb) {
      cb.checked = true;
      cb.dispatchEvent(new Event('input', { bubbles: true }));
      cb.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /^Update$/i }).click({ force: true });
  await page.waitForTimeout(1500);
  await shot(page, 't1-elevated');
}

async function runScript(page) {
  await page.goto(`${BASE}/nav_to.do?uri=sys.scripts.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(4000);
  await shot(page, 't2-scripts');

  const target = page.frame({ name: 'gsft_main' }) || page;
  const ta = target.locator('textarea#script, textarea[name="script"], textarea').first();
  await ta.waitFor({ state: 'visible', timeout: 30000 });
  await ta.fill(SCRIPT);
  await target.locator('input[value="Run script"]').click();
  await page.waitForTimeout(8000);
  await shot(page, 't3-result');
  const text = await target.locator('body').innerText().catch(() => page.locator('body').innerText());
  console.log('SCRIPT:\n', (await text).slice(0, 4000));
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false, slowMo: 35, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  // Capture 404 details
  page.on('response', async (res) => {
    if (res.url().includes('/now/pod-3')) {
      console.log('RESP', res.status(), res.url().slice(0, 120));
    }
  });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);

  try {
    await elevate(page);
  } catch (e) {
    console.log('elevate error', e.message);
  }

  await runScript(page);

  // Verify ACLs via API
  const auth = Buffer.from(`${user}:${pass}`).toString('base64');
  const acls = await (
    await fetch(`${BASE}/api/now/table/sys_security_acl?sysparm_query=nameSTARTSWITHnow.pod-3&sysparm_fields=name,sys_id,active`, {
      headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
    })
  ).json();
  console.log('ACLS now', JSON.stringify(acls));

  // Open workspace
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 't4-home');
  console.log('HOME', page.url(), (await page.locator('body').innerText()).slice(0, 2000));

  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 't5-list');
  console.log('LIST', page.url(), (await page.locator('body').innerText()).slice(0, 2500));

  // From Workspaces menu
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape');
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(1000);
  await shot(page, 't6-menu');
  await page.getByText('POD 3', { exact: true }).click();
  await page.waitForTimeout(8000);
  await shot(page, 't7-opened');
  console.log('OPENED', page.url(), (await page.locator('body').innerText()).slice(0, 2000));

  console.log('Keeping open 3 minutes');
  await page.waitForTimeout(180000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
