import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const EXP_ID = '8e6681cdc35a8b10ba6476ec0501312c';
const LIST_ID = '094801c1c39a8b10ba6476ec050131f2';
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
  console.log('shot', name, page.url());
}

async function dismiss(page) {
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
  }
  if (await page.getByRole('button', { name: /^Yes$/i }).isVisible({ timeout: 400 }).catch(() => false)) {
    await page.getByRole('button', { name: /^Yes$/i }).click().catch(() => {});
  }
}

async function waitReady(page) {
  for (let i = 0; i < 40; i++) {
    const t = await page.locator('body').innerText().catch(() => '');
    if (t && !/^Loading/i.test(t.trim()) && !t.includes('Loading...')) return t;
    await page.waitForTimeout(1000);
  }
  return page.locator('body').innerText();
}

async function clickFirstEnabled(page, labels) {
  for (const label of labels) {
    const btn = page.getByRole('button', { name: label }).first();
    if (await btn.isVisible({ timeout: 1000 }).catch(() => false) && (await btn.isEnabled().catch(() => false))) {
      console.log('click', String(label));
      await btn.click();
      await page.waitForTimeout(2500);
      return true;
    }
  }
  return false;
}

async function createPage(page, { fromScratch = true, templateText = null, name = 'Home' } = {}) {
  // Ensure on experience overview
  if (!page.url().includes(`/experience/${EXP_ID}`) || page.url().includes('/edit/')) {
    await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
      waitUntil: 'domcontentloaded',
      timeout: 120000,
    });
    await page.waitForTimeout(6000);
  }
  await dismiss(page);
  await waitReady(page);
  await shot(page, `z-before-${name}`);

  const createBtn = page.getByRole('button', { name: /create new page/i }).first();
  const plus = page.getByRole('button', { name: /^\+$/ }).first();
  if (await createBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
    await createBtn.click();
  } else if (await plus.isVisible({ timeout: 2000 }).catch(() => false)) {
    await plus.click();
  } else {
    // try + next to Pages and variants
    await page.locator('text=Pages and variants').locator('..').getByRole('button').first().click({ force: true });
  }
  await page.waitForTimeout(5000);
  await waitReady(page);
  await shot(page, `z-create-${name}`);
  console.log(`create ${name} wizard:`, (await page.locator('body').innerText()).slice(0, 1500));

  if (fromScratch) {
    const scratch = page.getByText(/create from scratch|from scratch/i).first();
    if (await scratch.isVisible({ timeout: 4000 }).catch(() => false)) {
      await scratch.click();
      await page.waitForTimeout(2000);
    }
  } else if (templateText) {
    const tpl = page.getByText(new RegExp(templateText, 'i')).first();
    if (await tpl.isVisible({ timeout: 4000 }).catch(() => false)) {
      await tpl.click();
      await page.waitForTimeout(1000);
    }
    await clickFirstEnabled(page, [/use template/i]);
  }

  // Fill name
  const nameBox = page.getByRole('textbox', { name: /^Name$/i }).or(page.getByLabel(/^Name$/i)).first();
  if (await nameBox.isVisible({ timeout: 4000 }).catch(() => false)) {
    await nameBox.fill(name);
  }

  // Advance wizard
  for (let i = 0; i < 8; i++) {
    await shot(page, `z-${name}-step-${i}`);
    const text = await page.locator('body').innerText();
    console.log(`${name} step ${i}:`, text.slice(0, 300).replace(/\s+/g, ' '));

    // landing page checkbox if present for Home
    if (name === 'Home') {
      const landing = page.getByRole('checkbox', { name: /landing/i });
      if (await landing.isVisible({ timeout: 500 }).catch(() => false)) {
        await landing.check({ force: true }).catch(() => {});
      }
    }

    const advanced = await clickFirstEnabled(page, [
      /continue/i,
      /looks good/i,
      /^create$/i,
      /^next$/i,
      /^done$/i,
    ]);
    if (page.url().includes('/edit/experience/')) {
      console.log(`${name} created, in editor`);
      break;
    }
    if (!advanced) break;
  }
  await shot(page, `z-${name}-done`);
  return page.url();
}

async function addHomeContent(page) {
  if (!page.url().includes('/edit/experience/')) {
    // open home editor from experience if possible
    await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
      waitUntil: 'domcontentloaded',
      timeout: 120000,
    });
    await page.waitForTimeout(6000);
    const editor = page.getByRole('link', { name: /^Editor$/i }).first();
    if (await editor.isVisible({ timeout: 5000 }).catch(() => false)) {
      await editor.click();
      await page.waitForTimeout(8000);
    }
  }
  await dismiss(page);
  await waitReady(page);
  await shot(page, 'z-home-editor');

  // Add single column
  const add = page.getByRole('button', { name: /add content/i }).first();
  if (await add.isVisible({ timeout: 8000 }).catch(() => false)) {
    await add.click();
    await page.waitForTimeout(2000);
    const single = page.getByText('Single column', { exact: true });
    if (await single.isVisible({ timeout: 5000 }).catch(() => false)) {
      await single.click();
      await page.waitForTimeout(2500);
    }
  }

  // Add stylized text
  if (await page.getByRole('button', { name: /add content/i }).first().isVisible({ timeout: 3000 }).catch(() => false)) {
    await page.getByRole('button', { name: /add content/i }).first().click();
    await page.waitForTimeout(1200);
    const tab = page.getByText('Components', { exact: true }).first();
    if (await tab.isVisible({ timeout: 1500 }).catch(() => false)) await tab.click();
    const search = page.locator('sn-uitbk-commons-search-box').first();
    if (await search.isVisible({ timeout: 2000 }).catch(() => false)) {
      await search.click({ force: true });
      await page.keyboard.type('Stylized Text', { delay: 30 });
      await page.waitForTimeout(1200);
      const item = page.getByText('Stylized Text', { exact: true }).first();
      if (await item.isVisible({ timeout: 2000 }).catch(() => false)) {
        await item.click();
        await page.waitForTimeout(1500);
        await page.getByRole('button', { name: /^Cancel$/i }).click().catch(() => {});
      }
    }
  }

  // Try set text
  const textBox = page.getByRole('textbox', { name: /^Text$/i }).first();
  if (await textBox.isVisible({ timeout: 2000 }).catch(() => false)) {
    await textBox.fill('POD 3 Incidents');
  }

  const save = page.getByRole('button', { name: /^Save$/i }).first();
  for (let i = 0; i < 15; i++) {
    if (await save.isEnabled().catch(() => false)) {
      await save.click();
      await page.waitForTimeout(4000);
      console.log('Home content saved');
      break;
    }
    await page.waitForTimeout(400);
  }
  await shot(page, 'z-home-saved');
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false, slowMo: 50, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);

  await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(7000);
  await dismiss(page);
  const overview = await waitReady(page);
  console.log('overview', overview.slice(0, 1500));
  await shot(page, 'z0-overview');

  // Create Home if missing
  if (/no pages in this experience/i.test(overview) || !/Landing page/i.test(overview)) {
    await createPage(page, { fromScratch: true, name: 'Home' });
    await addHomeContent(page);
  } else {
    console.log('Pages already exist');
    await addHomeContent(page);
  }

  // Create List page with template
  await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(6000);
  const ov2 = await waitReady(page);
  if (!/\/list\//i.test(ov2)) {
    await createPage(page, { fromScratch: false, templateText: 'List', name: 'List' });
  } else {
    // create variant if needed
    const newVariant = page.getByRole('button', { name: /new variant/i }).first();
    if (await newVariant.isVisible({ timeout: 3000 }).catch(() => false)) {
      await newVariant.click();
      await page.waitForTimeout(8000);
      await waitReady(page);
      for (let i = 0; i < 8; i++) {
        if (!(await clickFirstEnabled(page, [/use template/i, /continue/i, /looks good/i, /^create$/i]))) break;
        if (page.url().includes('/edit/experience/')) break;
      }
    }
  }

  // Cache flush
  await page.goto(`${BASE}/nav_to.do?uri=sys.scripts.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(3000);
  const frame = page.frame({ name: 'gsft_main' }) || page;
  await frame.locator('textarea#script, textarea').first().fill('gs.cacheFlush(); gs.info("ok");');
  await frame.locator('input[value="Run script"]').click();
  await page.waitForTimeout(4000);

  // Verify
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(10000);
  await shot(page, 'z-final-home');
  console.log('HOME', page.url(), (await page.locator('body').innerText()).slice(0, 2500));

  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(10000);
  await shot(page, 'z-final-list');
  console.log('LIST', page.url(), (await page.locator('body').innerText()).slice(0, 3000));

  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.keyboard.press('Escape');
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(1000);
  await page.getByText('POD 3', { exact: true }).click();
  await page.waitForTimeout(10000);
  await shot(page, 'z-final-menu');
  console.log('MENU', page.url(), (await page.locator('body').innerText()).slice(0, 2500));

  console.log('Browser open 4 minutes');
  await page.waitForTimeout(240000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
