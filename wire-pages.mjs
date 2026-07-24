import fs from 'fs';

const BASE = 'https://dev311475.service-now.com';
const CFG = '87b98185c39a8b10ba6476ec0501317d';
const LIST_ST = '10ba4d09c39a8b10ba6476ec050131e2';
const HOME_MP = '7baa4d09c39a8b10ba6476ec05013172';
const LIST_ID = '094801c1c39a8b10ba6476ec050131f2';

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

async function api(user, pass, method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: headers(user, pass),
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  console.log(method, path.split('?')[0], res.status, JSON.stringify(json).slice(0, 500));
  return { status: res.status, json };
}

async function main() {
  const { user, pass } = readCreds();
  const sample = JSON.parse(fs.readFileSync('sample-list-mp.json', 'utf8'));

  // Create list macroponent
  const mp = await api(user, pass, 'POST', '/api/now/table/sys_ux_macroponent', {
    name: 'POD 3 List Page',
    category: 'page',
    composition: sample.composition,
    layout: sample.layout || '',
    props: sample.props || '',
  });
  const listMpId = mp.json.result?.sys_id;
  if (!listMpId) {
    console.error('Failed to create list macroponent');
    process.exit(1);
  }

  const macroponentConfig = JSON.stringify({
    bare: { type: 'JSON_LITERAL', value: true },
    headerLevel: { type: 'JSON_LITERAL', value: '1' },
    headingOnlyVisibleToScreenReaders: { type: 'JSON_LITERAL', value: false },
    interceptNotifications: { type: 'JSON_LITERAL', value: false },
    label: { type: 'JSON_LITERAL', value: '' },
    propagateNotifications: { type: 'JSON_LITERAL', value: false },
    scrollable: { type: 'JSON_LITERAL', value: 'y' },
  });

  // Create list screen if missing
  const existing = await api(
    user,
    pass,
    'GET',
    `/api/now/table/sys_ux_screen?sysparm_query=screen_type=${LIST_ST}&sysparm_limit=1`
  );
  let listScreenId = existing.json.result?.[0]?.sys_id;
  if (!listScreenId) {
    const screen = await api(user, pass, 'POST', '/api/now/table/sys_ux_screen', {
      name: 'Default',
      screen_type: LIST_ST,
      macroponent: listMpId,
      app_config: CFG,
      active: true,
      order: 0,
      macroponent_config: macroponentConfig,
    });
    listScreenId = screen.json.result?.sys_id;
  } else {
    await api(user, pass, 'PATCH', `/api/now/table/sys_ux_screen/${listScreenId}`, {
      macroponent: listMpId,
      app_config: CFG,
      active: true,
      macroponent_config: macroponentConfig,
    });
  }
  console.log('listScreenId', listScreenId);

  // Copy a working home page composition onto our home MP
  const homeRoute = await api(
    user,
    pass,
    'GET',
    '/api/now/table/sys_ux_app_route?sysparm_query=app_config=5bba520177d2311055f78f71ef5a99e5^route_type=home&sysparm_limit=1'
  );
  const homeSt = homeRoute.json.result?.[0]?.screen_type?.value;
  if (homeSt) {
    const hs = await api(
      user,
      pass,
      'GET',
      `/api/now/table/sys_ux_screen?sysparm_query=screen_type=${homeSt}^active=true&sysparm_limit=1`
    );
    const hmpId = hs.json.result?.[0]?.macroponent?.value;
    if (hmpId) {
      const hmp = await api(user, pass, 'GET', `/api/now/table/sys_ux_macroponent/${hmpId}`);
      fs.writeFileSync('sample-home-mp.json', JSON.stringify(hmp.json.result, null, 2));
      await api(user, pass, 'PATCH', `/api/now/table/sys_ux_macroponent/${HOME_MP}`, {
        composition: hmp.json.result.composition || '',
        layout: hmp.json.result.layout || '',
        props: hmp.json.result.props || '',
      });
    }
  }

  // Ensure list columns are useful
  await api(user, pass, 'PATCH', `/api/now/table/sys_ux_list/${LIST_ID}`, {
    columns: 'number,short_description,priority,state,assigned_to,opened_at,caller_id',
    condition: 'active=true',
    category: 'Incidents',
    order: 100,
  });

  console.log('DONE setup. List ID:', LIST_ID);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
