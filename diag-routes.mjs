import fs from 'fs';

const BASE = 'https://dev311475.service-now.com';
const APP_CONFIG = '87b98185c39a8b10ba6476ec0501317d';
const OLD_HOME_ROUTE = '4cba4d09c39a8b10ba6476ec050131c9';
const NEW_HOME_ROUTE = 'ad0afb05c3520f10ba6476ec05013162';
const NEW_HOME_SCREEN = '020afb05c3520f10ba6476ec050131be';
const NEW_HOME_MACRO = '3d0afb05c3520f10ba6476ec0501316f';
const OLD_HOME_SCREEN = 'ccba4d09c39a8b10ba6476ec050131bc';
const OLD_HOME_MACRO = '7baa4d09c39a8b10ba6476ec05013172';
const SOW_CONFIG = '4d69d0ed73c4301045216238edf6a7ea';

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

async function get(user, pass, path) {
  const res = await fetch(`${BASE}${path}`, { headers: auth(user, pass) });
  return res.json();
}

async function main() {
  const { user, pass } = readCreds();

  // POD 3 routes
  const routes = await get(
    user,
    pass,
    `/api/now/table/sys_ux_app_route?sysparm_query=app_config=${APP_CONFIG}&sysparm_display_value=false&sysparm_limit=20`,
  );
  console.log(
    'POD3 routes',
    (routes.result || []).map((r) => ({
      id: r.sys_id,
      name: r.name,
      type: r.route_type,
      fields: r.fields,
      optional: r.optional_parameters,
      ws: r.parent_macroponent_composition_element_id,
      screen_type: r.screen_type,
      order: r.order,
    })),
  );

  // SOW home routes
  const sowRoutes = await get(
    user,
    pass,
    `/api/now/table/sys_ux_app_route?sysparm_query=app_config=${SOW_CONFIG}^route_type=home&sysparm_limit=5`,
  );
  console.log(
    'SOW home',
    (sowRoutes.result || []).map((r) => ({
      id: r.sys_id,
      name: r.name,
      type: r.route_type,
      fields: r.fields,
      optional: r.optional_parameters,
      ws: r.parent_macroponent_composition_element_id,
      screen_type: r.screen_type,
    })),
  );

  // Screens for both home screen types
  for (const label of ['old', 'new']) {
    const routeId = label === 'old' ? OLD_HOME_ROUTE : NEW_HOME_ROUTE;
    const route = (await get(user, pass, `/api/now/table/sys_ux_app_route/${routeId}`)).result;
    const st = route?.screen_type?.value || route?.screen_type;
    const screens = await get(
      user,
      pass,
      `/api/now/table/sys_ux_screen?sysparm_query=screen_type=${st}&sysparm_fields=sys_id,name,active,macroponent,order&sysparm_limit=10`,
    );
    console.log(label, 'screen_type', st, 'screens', screens.result);

    const macroId =
      label === 'old' ? OLD_HOME_MACRO : screens.result?.[0]?.macroponent?.value || NEW_HOME_MACRO;
    const macro = (await get(user, pass, `/api/now/table/sys_ux_macroponent/${macroId}`)).result;
    let composition = macro?.composition;
    try {
      composition = typeof composition === 'string' ? JSON.parse(composition) : composition;
    } catch {}
    console.log(label, 'macro', macroId, {
      name: macro?.name,
      root: macro?.root_component,
      compLen: Array.isArray(composition) ? composition.length : typeof composition,
      sample: Array.isArray(composition)
        ? composition.slice(0, 2).map((c) => ({
            elementId: c.elementId || c.id,
            definition: c.definition?.id || c.definition,
            component: c.component,
          }))
        : String(composition).slice(0, 200),
    });
  }

  // Find a working Incident Dashboard style macroponent composition from another experience
  const dashScreens = await get(
    user,
    pass,
    `/api/now/table/sys_ux_screen?sysparm_query=nameLIKEIncident Dashboard^ORnameLIKEopen incidents&sysparm_fields=sys_id,name,macroponent,app_config&sysparm_limit=10`,
  );
  console.log('dash screens', dashScreens.result);

  // Preview UIB page settings for new home - screen type
  const stNew = (await get(user, pass, `/api/now/table/sys_ux_screen_type/610a3b05c3520f10ba6476ec0501314c`))
    .result;
  console.log('new screen_type', {
    name: stNew?.name,
    path: stNew?.path,
  });
  const stOld = (await get(user, pass, `/api/now/table/sys_ux_screen_type/ebaa4d09c39a8b10ba6476ec05013168`))
    .result;
  console.log('old screen_type', {
    name: stOld?.name,
    path: stOld?.path,
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
