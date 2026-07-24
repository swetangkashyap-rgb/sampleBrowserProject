import { chromium } from 'playwright';
import fs from 'fs';

const BASE = 'https://dev311475.service-now.com';
const EXP = '8e6681cdc35a8b10ba6476ec0501312c';
const PAGE = 'ad0afb05c3520f10ba6476ec05013162'; // from editor URL

function readCreds() {
  const raw = fs.readFileSync('creds', 'utf8');
  return {
    user: raw.match(/Username\s*-\s*(.+)/i)[1].trim(),
    pass: raw.match(/Password\s*-\s*(.+)/i)[1].trim(),
  };
}

function auth(user, pass) {
  return {
    Authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
}

async function api(user, pass, path) {
  const res = await fetch(`${BASE}${path}`, { headers: auth(user, pass) });
  const json = await res.json();
  return json;
}

async function main() {
  const { user, pass } = readCreds();

  // Experience
  const exp = await api(user, pass, `/api/now/table/sys_ux_page_registry/${EXP}`);
  console.log('experience', {
    name: exp.result?.name,
    path: exp.result?.path,
    parent_app: exp.result?.parent_app?.value || exp.result?.parent_app,
    landing_path: exp.result?.landing_path,
    active: exp.result?.active,
  });

  // Routes for this experience
  const routes = await api(
    user,
    pass,
    `/api/now/table/sys_ux_app_route?sysparm_query=experience_name=${EXP}^ORparent_macroponent=${EXP}^ORpage_registry=${EXP}&sysparm_fields=sys_id,name,route_type,path,screen,active,page&sysparm_limit=50`,
  );
  console.log('routes by loose query', routes.result?.length);

  const routes2 = await api(
    user,
    pass,
    `/api/now/table/sys_ux_app_route?sysparm_query=pageLIKE${PAGE}^ORsys_idISNOTEMPTY&sysparm_fields=sys_id,name,route_type,path,screen,page,parent_macroponent&sysparm_limit=5`,
  );

  // App routes linked to registry
  const routes3 = await api(
    user,
    pass,
    `/api/now/table/sys_ux_app_route?sysparm_query=parent_macroponent.sys_id=${EXP}^ORpage=${PAGE}&sysparm_display_value=all&sysparm_limit=30`,
  );
  console.log(
    'routes3',
    (routes3.result || []).map((r) => ({
      id: r.sys_id?.value || r.sys_id,
      name: r.name?.display_value || r.name,
      path: r.path?.display_value || r.path,
      route_type: r.route_type?.display_value || r.route_type,
      page: r.page?.value || r.page,
      screen: r.screen?.value || r.screen,
    })),
  );

  // UX pages
  const pages = await api(
    user,
    pass,
    `/api/now/table/sys_ux_page?sysparm_query=sys_id=${PAGE}^ORname=Home&sysparm_display_value=all&sysparm_limit=10`,
  );
  console.log(
    'pages',
    (pages.result || []).map((p) => ({
      id: p.sys_id?.value || p.sys_id,
      name: p.name?.display_value || p.name,
      path: p.path?.display_value || p.path,
    })),
  );

  // Screens for Home page
  const screens = await api(
    user,
    pass,
    `/api/now/table/sys_ux_screen?sysparm_query=page=${PAGE}^ORnameLIKEHome&sysparm_display_value=all&sysparm_limit=20`,
  );
  console.log(
    'screens',
    (screens.result || []).slice(0, 10).map((s) => ({
      id: s.sys_id?.value || s.sys_id,
      name: s.name?.display_value || s.name,
      page: s.page?.value || s.page,
      active: s.active?.value || s.active,
      macroponent: s.macroponent?.value || s.macroponent,
    })),
  );

  // Compare with SOW or another working workspace route payload via browser
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded' });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);

  for (const url of [`${BASE}/now/pod-3/home`, `${BASE}/now/pod-3`, `${BASE}/now/sow/home`]) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForTimeout(8000);
    const payload = await page.evaluate(() => {
      try {
        const raw = window.__initialRoutePayload;
        if (!raw) return null;
        const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return {
          route: p.route || p?.context?.route,
          experience: p.experience || p?.context?.experience,
          pageMeta: p.pageMeta ? Object.keys(p.pageMeta) : null,
          keys: Object.keys(p).slice(0, 30),
          has404: /page not found/i.test(document.body?.innerText || ''),
        };
      } catch (e) {
        return { err: String(e) };
      }
    });
    console.log('URL', url, payload);
    await page.screenshot({ path: `screenshots/diag-${url.split('/').slice(-2).join('-')}.png` });
  }

  // ACLs
  const acls = await api(
    user,
    pass,
    `/api/now/table/sys_security_acl?sysparm_query=nameSTARTSWITHnow.pod-3&sysparm_fields=sys_id,name,active,operation&sysparm_limit=20`,
  );
  console.log('acls', acls.result);

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
