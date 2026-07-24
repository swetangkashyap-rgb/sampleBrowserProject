import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const SCREEN_DIR = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(SCREEN_DIR, { recursive: true });

function readCreds() {
  const raw = fs.readFileSync(path.join(process.cwd(), 'creds'), 'utf8');
  const user = raw.match(/Username\s*-\s*(.+)/i)?.[1]?.trim();
  const pass = raw.match(/Password\s*-\s*(.+)/i)?.[1]?.trim();
  if (!user || !pass) throw new Error('Could not parse creds file');
  return { user, pass };
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(SCREEN_DIR, `${name}.png`), fullPage: false });
  console.log('shot', name, '|', page.url());
}

async function login(page, user, pass) {
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').waitFor({ state: 'visible', timeout: 60000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(6000);
}

async function openCreateExperience(page) {
  await page.goto(`${BASE}/now/builder/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(5000);

  // Exactly like the successful explore: header Create is first, Experience Create is second among role buttons named Create
  // From earlier dump: header Create, then Experience/Page collection/Controller/Preset Creates
  const creates = page.getByRole('button', { name: 'Create' });
  const count = await creates.count();
  console.log('Create button count:', count);

  // Prefer clicking Create that is a sibling/descendant near the Experience heading text
  const experienceHeading = page.getByRole('heading', { name: 'Experience' }).or(page.locator('h3,h4,div').filter({ hasText: /^Experience$/ }));
  // Click via evaluate for reliability
  const clicked = await page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll('h2,h3,h4,div,span,p'));
    const exp = nodes.find((n) => n.childNodes.length && n.textContent.trim() === 'Experience' && n.textContent.includes('web interface') === false);
    // Find card containing exact Experience title and description
    const cards = Array.from(document.querySelectorAll('div,article,section,li'));
    const card = cards.find((c) => {
      const t = c.innerText || '';
      return t.includes('Experience') && t.includes('web interface') && t.includes('Create') && t.length < 400;
    });
    if (!card) return 'no-card';
    const btn = Array.from(card.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Create');
    if (!btn) return 'no-btn';
    btn.click();
    return 'clicked';
  });
  console.log('openCreateExperience evaluate:', clicked);
  if (clicked !== 'clicked') {
    // Fallback: nth(1) worked in explore-create
    await creates.nth(1).click();
  }
  await page.waitForTimeout(2500);
}

async function pickAppShell(page, input) {
  await input.click();
  await input.fill('');
  await input.type('Workspace App Shell', { delay: 40 });
  await page.waitForTimeout(2500);
  await shot(page, '31-appshell');

  // Try several suggestion selectors
  const options = [
    page.getByRole('option').filter({ hasText: /workspace/i }).first(),
    page.locator('[role="listbox"] >> text=/Workspace/i').first(),
    page.locator('text=/^Workspace App Shell/i').first(),
    page.locator('text=/Workspace/i').nth(1),
  ];
  for (const opt of options) {
    if (await opt.isVisible({ timeout: 1500 }).catch(() => false)) {
      const txt = await opt.innerText().catch(() => '');
      console.log('Picking app shell:', txt.slice(0, 80));
      await opt.click();
      return true;
    }
  }
  await input.press('ArrowDown');
  await page.waitForTimeout(200);
  await input.press('Enter');
  return false;
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false, slowMo: 70, args: ['--start-maximized'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  await login(page, user, pass);
  await openCreateExperience(page);
  await shot(page, '30-modal');

  // Wait for experience modal (not page collection)
  const modalTitle = page.locator('text=Create an experience').first();
  await modalTitle.waitFor({ state: 'visible', timeout: 20000 });

  // Find inputs inside the modal by labels using nearby structure
  const nameInput = page.locator('input[placeholder*="name" i], input').filter({ has: page.locator('xpath=self::*') }).first();

  // More reliable: get all visible text inputs in the modal area
  const inputs = page.locator('input:visible');
  const inputCount = await inputs.count();
  console.log('Visible inputs:', inputCount);
  for (let i = 0; i < Math.min(inputCount, 8); i++) {
    const ph = await inputs.nth(i).getAttribute('placeholder');
    const aria = await inputs.nth(i).getAttribute('aria-label');
    const name = await inputs.nth(i).getAttribute('name');
    console.log(`input[${i}] placeholder=${ph} aria=${aria} name=${name}`);
  }

  // Name is usually first empty text field in modal
  await inputs.nth(0).fill('POD 3');

  // App shell
  await pickAppShell(page, inputs.nth(1));
  await page.waitForTimeout(1000);

  // Re-query inputs after selection (DOM may change)
  const inputs2 = page.locator('input:visible');
  // URL path - find by placeholder
  const urlPath = page.locator('input[placeholder*="URL" i]').first();
  if (await urlPath.isVisible({ timeout: 2000 }).catch(() => false)) {
    await urlPath.fill('pod-3');
  } else {
    // typically 3rd input (0 name, 1 shell, 2 url, 3 landing)
    await inputs2.nth(2).fill('pod-3');
  }

  await shot(page, '32-filled');

  const createBtn = page.getByRole('button', { name: /^Create$/ }).last();
  // The modal Create is near Cancel
  const modalCreate = page.locator('button:has-text("Cancel")').locator('xpath=following-sibling::button[1]').or(
    page.locator('button').filter({ hasText: /^Create$/ }).filter({ hasNotText: 'Cancel' })
  );

  // Click Create next to Cancel
  const cancel = page.getByRole('button', { name: 'Cancel' });
  const createNearCancel = cancel.locator('xpath=../button[contains(.,"Create")]').or(
    page.locator('button:text-is("Create")').filter({ has: page.locator(':near(:text("Cancel"))') })
  );

  // Simplest: evaluate click enabled Create in modal
  const created = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const create = buttons.find((b) => b.textContent.trim() === 'Create' && !b.disabled && b.offsetParent !== null);
    // Prefer the one near Cancel
    const cancel = buttons.find((b) => b.textContent.trim() === 'Cancel');
    if (cancel) {
      const parent = cancel.parentElement;
      const btn = parent && Array.from(parent.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Create');
      if (btn && !btn.disabled) {
        btn.click();
        return 'modal-create';
      }
    }
    if (create) {
      create.click();
      return 'any-create';
    }
    return 'none';
  });
  console.log('Create click:', created);

  await page.waitForTimeout(8000);
  await shot(page, '33-after-create');
  console.log('URL:', page.url());
  console.log((await page.locator('body').innerText()).slice(0, 2000));

  // Persist auth state
  await page.context().storageState({ path: path.join(process.cwd(), 'auth.json') });
  console.log('Saved auth.json; keeping browser open 2 min');
  await page.waitForTimeout(120000);
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
