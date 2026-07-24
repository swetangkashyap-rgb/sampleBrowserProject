import fs from 'fs';

const BASE = 'https://dev311475.service-now.com';
const EXP_ID = '8e6681cdc35a8b10ba6476ec0501312c';
const LIST_CFG = '4d4885cdc35a8b10ba6476ec05013199';
const DASH_ID = '594841c1c39a8b10ba6476ec05013131';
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
  return { status: res.status, json };
}

async function main() {
  const { user, pass } = readCreds();

  // Full experience record
  const exp = await api(user, pass, 'GET', `/api/now/table/sys_ux_page_registry/${EXP_ID}`);
  console.log('EXP fields:', Object.keys(exp.json.result || {}));
  console.log('EXP:', JSON.stringify(exp.json.result, null, 2).slice(0, 3000));

  // Find a working workspace for reference (Agent Workspace / SOW / any with routes)
  const apps = await api(
    user,
    pass,
    'GET',
    '/api/now/table/sys_ux_page_registry?sysparm_query=active=true^pathISNOTEMPTY&sysparm_limit=10&sysparm_fields=sys_id,title,path,parent_app'
  );
  console.log('apps:', JSON.stringify(apps.json.result, null, 2));

  // App configs for our experience's parent app
  const parentApp = exp.json.result?.parent_app?.value;
  console.log('parentApp', parentApp);
  const configs = await api(
    user,
    pass,
    'GET',
    `/api/now/table/sys_ux_app_config?sysparm_query=experience_name=${EXP_ID}^ORsys_idISNOTEMPTY&sysparm_limit=5`
  );
  console.log('configs sample keys', Object.keys(configs.json.result?.[0] || {}));

  // Look up app config linked to parent
  const cfgByApp = await api(
    user,
    pass,
    'GET',
    `/api/now/table/sys_ux_app_config?sysparm_query=ux_app=${parentApp}^ORapp=${parentApp}&sysparm_limit=5`
  );
  console.log('cfgByApp', JSON.stringify(cfgByApp.json).slice(0, 2000));

  // Sample page properties from another experience
  const props = await api(
    user,
    pass,
    'GET',
    '/api/now/table/sys_ux_page_property?sysparm_query=name=listConfigId&sysparm_limit=2'
  );
  console.log('sample listConfigId props', JSON.stringify(props.json, null, 2).slice(0, 2500));

  // Routes for a known workspace
  const sampleApp = apps.json.result?.find((a) => a.path && a.path !== 'pod-3');
  if (sampleApp) {
    console.log('sample app', sampleApp);
    const routes = await api(
      user,
      pass,
      'GET',
      `/api/now/table/sys_ux_app_route?sysparm_query=parent_app=${sampleApp.parent_app?.value || ''}^ORexperience=${sampleApp.sys_id}&sysparm_limit=5`
    );
    console.log('sample routes', JSON.stringify(routes.json).slice(0, 2500));
  }

  // Our list record
  const list = await api(user, pass, 'GET', `/api/now/table/sys_ux_list/${LIST_ID}`);
  console.log('our list', JSON.stringify(list.json).slice(0, 1500));

  // Fix list to have active=true condition and proper configuration link
  const patchList = await api(user, pass, 'PATCH', `/api/now/table/sys_ux_list/${LIST_ID}`, {
    condition: 'active=true',
    configuration: LIST_CFG,
    category: 'Incidents',
    order: '100',
  });
  console.log('patch list', patchList.status, JSON.stringify(patchList.json).slice(0, 800));

  // Try page property with different field names based on sample
  const sampleProp = props.json.result?.[0];
  if (sampleProp) {
    const body = {
      name: 'listConfigId',
      type: sampleProp.type || 'string',
      value: LIST_CFG,
    };
    // copy reference field name
    for (const key of ['page', 'document', 'experience', 'ux_page']) {
      if (sampleProp[key]) {
        body[key] = EXP_ID;
        console.log('using prop field', key);
      }
    }
    if (!body.page && !body.document && !body.experience) {
      body.page = EXP_ID;
    }
    const propCreate = await api(user, pass, 'POST', '/api/now/table/sys_ux_page_property', body);
    console.log('prop create', propCreate.status, JSON.stringify(propCreate.json).slice(0, 1000));
  }

  // Dashboard details
  const dash = await api(user, pass, 'GET', `/api/now/table/par_dashboard/${DASH_ID}`);
  console.log('dash fields', Object.keys(dash.json.result || {}));
  console.log('dash', JSON.stringify(dash.json.result, null, 2).slice(0, 2000));

  // Update dashboard title
  const dashPatch = await api(user, pass, 'PATCH', `/api/now/table/par_dashboard/${DASH_ID}`, {
    title: 'POD 3 Incidents Dashboard',
    name: 'POD 3 Incidents Dashboard',
    description: 'Basic incidents overview for POD 3 workspace',
  });
  console.log('dash patch', dashPatch.status, JSON.stringify(dashPatch.json).slice(0, 800));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
