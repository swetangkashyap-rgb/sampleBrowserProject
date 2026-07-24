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

const SCRIPT = `try { GlideSecurityManager.get().enableElevatedRole('security_admin'); gs.info('elevated'); } catch(e) { gs.info('elevate: ' + e); }
var aclId;
var existing = new GlideRecord('sys_security_acl');
existing.addQuery('name', 'now.pod-3.*');
existing.query();
if (existing.next()) {
  aclId = existing.getUniqueValue();
  gs.info('exists ' + aclId);
} else {
  var acl = new GlideRecord('sys_security_acl');
  acl.initialize();
  acl.setValue('name', 'now.pod-3.*');
  acl.setValue('type', '${UX_ROUTE_TYPE}');
  acl.setValue('operation', 'read');
  acl.setValue('active', true);
  acl.setValue('admin_overrides', true);
  acl.setValue('decision_type', 'allow');
  acl.setValue('description', 'POD 3 workspace UX route access');
  aclId = acl.insert();
  gs.info('inserted ' + aclId + ' err=' + acl.getLastErrorMessage());
}
function ensureRole(aclSysId, roleName) {
  var role = new GlideRecord('sys_user_role');
  if (!role.get('name', roleName)) { gs.info('no role ' + roleName); return; }
  var ar = new GlideRecord('sys_security_acl_role');
  ar.addQuery('sys_security_acl', aclSysId);
  ar.addQuery('sys_user_role', role.getUniqueValue());
  ar.query();
  if (ar.next()) { gs.info('has ' + roleName); return; }
  ar.initialize();
  ar.sys_security_acl = aclSysId;
  ar.sys_user_role = role.getUniqueValue();
  gs.info('add ' + roleName + '=' + ar.insert());
}
if (aclId) { ensureRole(aclId, 'admin'); ensureRole(aclId, 'canvas_user'); }
gs.info('DONE_ACL=' + aclId);
`;

async function elevate(page) {
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(3000);
  await page.keyboard.press('Escape');
  await page.mouse.click(1410, 28);
  await page.waitForTimeout(1000);
  await page.getByText('Elevate role', { exact: true }).click();
  await page.waitForTimeout(2000);
  await shot(page, 's0-elevate');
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
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /^Update$/i }).click({ force: true });
  await page.waitForTimeout(2000);
  await shot(page, 's1-elevated');
}

async function runScript(page) {
  // Force classic UI without unified nav wrapper when possible
  await page.goto(`${BASE}/nav_to.do?uri=sys.scripts.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(4000);
  await shot(page, 's2-scripts');
  console.log(
    'frames',
    page.frames().map((f) => `${f.name()}:${f.url().slice(0, 100)}`)
  );

  let target = page.frame({ name: 'gsft_main' });
  if (!target) {
    // maybe already direct
    target = page;
  }

  const ta = target.locator('textarea#script, textarea[name="script"], textarea').first();
  await ta.waitFor({ state: 'visible', timeout: 30000 });
  await ta.fill(SCRIPT);
  await shot(page, 's3-filled');
  await target.locator('input[value="Run script"]').click();
  await page.waitForTimeout(8000);
  await shot(page, 's4-result');
  const text = await (target.locator('body').innerText().catch(() => page.locator('body').innerText()));
  console.log('SCRIPT OUT:\n', (await text).slice(0, 5000));
  return text;
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false, slowMo: 40, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);

  try {
    await elevate(page);
  } catch (e) {
    console.log('elevate failed', e.message);
  }

  await runScript(page);

  const auth = Buffer.from(`${user}:${pass}`).toString('base64');
  const acl = await (
    await fetch(`${BASE}/api/now/table/sys_security_acl?sysparm_query=name=now.pod-3.*&sysparm_limit=1`, {
      headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
    })
  ).json();
  console.log('ACL', JSON.stringify(acl));

  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 's5-home');
  console.log('HOME', page.url(), (await page.locator('body').innerText()).slice(0, 2000));

  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 's6-list');
  console.log('LIST', page.url(), (await page.locator('body').innerText()).slice(0, 2500));

  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape');
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(1000);
  await shot(page, 's7-menu');
  await page.getByText('POD 3', { exact: true }).click();
  await page.waitForTimeout(8000);
  await shot(page, 's8-opened');
  console.log('OPENED', page.url(), (await page.locator('body').innerText()).slice(0, 2000));

  console.log('Keeping open 3 minutes');
  await page.waitForTimeout(180000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
