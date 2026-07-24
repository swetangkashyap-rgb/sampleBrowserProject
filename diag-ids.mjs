import fs from 'fs';

const BASE = 'https://dev311475.service-now.com';
const EXP = '8e6681cdc35a8b10ba6476ec0501312c';
const PAGE = 'ad0afb05c3520f10ba6476ec05013162';
const VARIANT = '020afb05c3520f10ba6476ec050131be';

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
  };
}

async function get(user, pass, path) {
  const res = await fetch(`${BASE}${path}`, { headers: auth(user, pass) });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { status: res.status, text: text.slice(0, 200) };
  }
}

async function main() {
  const { user, pass } = readCreds();
  const ids = [PAGE, VARIANT, EXP];
  const tables = [
    'sys_ux_page',
    'sys_ux_screen',
    'sys_ux_app_route',
    'sys_ux_macroponent',
    'sys_ux_m2m_route_screen',
    'sys_ux_page_registry',
    'sys_ux_screen_type',
    'sys_ux_app_config',
    'sys_route',
  ];

  for (const id of ids) {
    console.log('\n=== ID', id, '===');
    for (const t of tables) {
      const j = await get(user, pass, `/api/now/table/${t}/${id}`);
      if (j.result) {
        const r = j.result;
        console.log(t, {
          name: r.name,
          path: r.path,
          route_type: r.route_type,
          parent_macroponent: r.parent_macroponent,
          screen_type: r.screen_type,
          page: r.page,
          experience: r.experience,
          app_config: r.app_config,
          active: r.active,
          keys: Object.keys(r).filter((k) => r[k] && !k.startsWith('sys_')).slice(0, 25),
        });
      }
    }
  }

  // Routes for experience via app_config
  const exp = (await get(user, pass, `/api/now/table/sys_ux_page_registry/${EXP}`)).result;
  console.log('\nexp fields', {
    name: exp?.name,
    path: exp?.path,
    admin_panel: exp?.admin_panel,
    parent_app: exp?.parent_app,
  });

  // Query routes where name contains home and recent
  const recentRoutes = await get(
    user,
    pass,
    `/api/now/table/sys_ux_app_route?sysparm_query=sys_created_onONToday@javascript:gs.beginningOfToday()@javascript:gs.endOfToday()^ORsys_created_by=admin&sysparm_query_category=Home&sysparm_fields=sys_id,name,path,route_type,parent_macroponent,screen,sys_created_on&sysparm_limit=50&sysparm_orderby=sys_created_on`,
  );
  console.log('\nrecent routes count', recentRoutes.result?.length);

  const homeRoutes = await get(
    user,
    pass,
    `/api/now/table/sys_ux_app_route?sysparm_query=path=home^ORname=Home^ORnameLIKEpod&sysparm_fields=sys_id,name,path,route_type,parent_macroponent,screen,sys_created_on&sysparm_limit=50`,
  );
  console.log(
    'home-ish routes',
    (homeRoutes.result || []).map((r) => ({
      id: r.sys_id,
      name: r.name,
      path: r.path,
      type: r.route_type,
      parent: r.parent_macroponent,
      created: r.sys_created_on,
    })),
  );

  // Routes with parent related to our experience app config
  const adminPanel = exp?.admin_panel?.value || exp?.admin_panel;
  console.log('admin_panel', adminPanel);
  if (adminPanel) {
    const byConfig = await get(
      user,
      pass,
      `/api/now/table/sys_ux_app_route?sysparm_query=app_config=${adminPanel}^ORparent_macroponent=${adminPanel}&sysparm_limit=30`,
    );
    console.log('routes by admin_panel', byConfig.result?.length, byConfig.result?.slice?.(0, 5));
  }

  // Compare SOW experience routes
  const sow = await get(
    user,
    pass,
    `/api/now/table/sys_ux_page_registry?sysparm_query=path=sow&sysparm_fields=sys_id,name,path,parent_app,admin_panel&sysparm_limit=3`,
  );
  console.log('sow registry', sow.result);

  // Screens created today by admin for our page ids
  const screens = await get(
    user,
    pass,
    `/api/now/table/sys_ux_screen?sysparm_query=sys_id=${VARIANT}^ORsys_id=${PAGE}&sysparm_display_value=all`,
  );
  console.log('screen direct', screens.result);

  // Macroponent
  const mac = await get(user, pass, `/api/now/table/sys_ux_macroponent/${PAGE}`);
  console.log('macro page?', mac.result ? { name: mac.result.name, root: mac.result.root_component, keys: Object.keys(mac.result).slice(0, 20) } : null);
  const mac2 = await get(user, pass, `/api/now/table/sys_ux_macroponent/${VARIANT}`);
  console.log('macro variant?', mac2.result ? { name: mac2.result.name } : null);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
