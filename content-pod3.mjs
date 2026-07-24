import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const EXP_ID = '8e6681cdc35a8b10ba6476ec0501312c';
const HOME_ROUTE = '4cba4d09c39a8b10ba6476ec050131c9';
const HOME_SCREEN = 'ccba4d09c39a8b10ba6476ec050131bc';
const LIST_ROUTE = 'd0ba8d09c39a8b10ba6476ec05013110';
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
  console.log('shot', name);
}

async function dismissTour(page) {
  const close = page.getByRole('button', { name: /close dialog/i });
  if (await close.isVisible({ timeout: 3000 }).catch(() => false)) {
    await close.click();
    await page.waitForTimeout(1000);
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
}

async function addComponent(page, searchTerm, pickText) {
  // Click Body add / + in content tree or stage
  const addBtns = [
    page.getByRole('button', { name: /^add content$/i }),
    page.getByRole('button', { name: /^\+$/ }),
    page.locator('[aria-label="Add content"]'),
    page.getByText('Add content', { exact: true }),
  ];
  for (const b of addBtns) {
    if (await b.first().isVisible({ timeout: 1500 }).catch(() => false)) {
      await b.first().click({ force: true });
      await page.waitForTimeout(1500);
      break;
    }
  }
  await shot(page, `i-add-${searchTerm}`);

  // Focus search inside component picker - pierce custom element
  const searchHost = page.locator('sn-uitbk-commons-search-box').first();
  if (await searchHost.isVisible({ timeout: 3000 }).catch(() => false)) {
    await searchHost.click({ force: true });
    await page.keyboard.type(searchTerm, { delay: 50 });
    await page.waitForTimeout(1500);
  } else {
    // try role searchbox
    const sb = page.getByRole('searchbox').or(page.locator('input[placeholder="Search"]')).first();
    if (await sb.isVisible({ timeout: 2000 }).catch(() => false)) {
      await sb.click();
      await sb.fill(searchTerm);
      await page.waitForTimeout(1500);
    }
  }
  await shot(page, `i-search-${searchTerm}`);

  const pick = page.getByText(pickText, { exact: false }).first();
  if (await pick.isVisible({ timeout: 4000 }).catch(() => false)) {
    await pick.click({ force: true });
    await page.waitForTimeout(2000);
    // Cancel preset modal if any
    const cancel = page.getByRole('button', { name: /cancel/i });
    if (await cancel.isVisible({ timeout: 2000 }).catch(() => false)) {
      await cancel.click();
      await page.waitForTimeout(1000);
    }
    console.log('added', pickText);
    return true;
  }
  console.log('could not pick', pickText);
  return false;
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

  // Open home editor directly
  const editorUrl = `${BASE}/now/builder/ui/edit/experience/${EXP_ID}/${HOME_ROUTE}/${HOME_SCREEN}`;
  await page.goto(editorUrl, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await dismissTour(page);
  await shot(page, 'i1-editor');
  console.log((await page.locator('body').innerText()).slice(0, 2000));

  // Add layout then components
  await addComponent(page, 'Single Column', 'Single Column Layout');
  await page.waitForTimeout(1000);
  await addComponent(page, 'Stylized Text', 'Stylized Text');
  await page.waitForTimeout(1000);
  await addComponent(page, 'Data Visualization', 'Data Visualization');
  await page.waitForTimeout(1000);
  await addComponent(page, 'List', 'List');
  await shot(page, 'i2-components');

  // Save
  const save = page.getByRole('button', { name: /^Save$/i }).first();
  if (await save.isVisible({ timeout: 3000 }).catch(() => false)) {
    await save.click();
    await page.waitForTimeout(3000);
  }
  await shot(page, 'i3-saved');

  // Create list page variant via experience page
  await page.goto(`${BASE}/now/builder/ui/experience/${EXP_ID}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(6000);
  await dismissTour(page);

  const newVariant = page.getByRole('button', { name: /new variant|\+ new variant/i }).first();
  if (await newVariant.isVisible({ timeout: 5000 }).catch(() => false)) {
    await newVariant.click();
    await page.waitForTimeout(3000);
    await shot(page, 'i4-variant');
    // Use list template if shown
    const useTpl = page.getByRole('button', { name: /use template/i }).first();
    if (await useTpl.isVisible({ timeout: 3000 }).catch(() => false)) {
      // select list template card first if needed
      const listTpl = page.getByText(/list page template|standard list/i).first();
      if (await listTpl.isVisible({ timeout: 2000 }).catch(() => false)) await listTpl.click();
      await useTpl.click();
      await page.waitForTimeout(2000);
    }
    for (const label of [/continue/i, /looks good/i, /^create$/i]) {
      const btn = page.getByRole('button', { name: label }).first();
      if (await btn.isVisible({ timeout: 2000 }).catch(() => false) && (await btn.isEnabled())) {
        await btn.click();
        await page.waitForTimeout(2000);
      }
    }
    await shot(page, 'i5-variant-done');
  }

  // Open workspace
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 'i6-home');
  console.log('HOME', page.url(), (await page.locator('body').innerText()).slice(0, 2000));

  await page.goto(`${BASE}/now/pod-3/list/${LIST_ID}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(8000);
  await shot(page, 'i7-list');
  console.log('LIST', page.url(), (await page.locator('body').innerText()).slice(0, 2000));

  // Workspaces menu open POD 3
  await page.goto(`${BASE}/now/nav/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(3000);
  await page.getByText('Workspaces', { exact: true }).first().click();
  await page.waitForTimeout(800);
  await page.locator('[role="menu"], [role="listbox"], nav').getByText('POD 3', { exact: true }).first().click({ force: true }).catch(async () => {
    await page.getByText('POD 3', { exact: true }).last().click({ force: true });
  });
  await page.waitForTimeout(8000);
  await shot(page, 'i8-menu-open');
  console.log('MENU', page.url(), (await page.locator('body').innerText()).slice(0, 1500));

  console.log('Browser staying open 4 minutes for review');
  await page.waitForTimeout(240000);
  await browser.close();
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
