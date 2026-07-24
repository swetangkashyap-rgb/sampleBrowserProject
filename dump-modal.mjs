import { chromium } from 'playwright';
import fs from 'fs';

const BASE = 'https://dev311475.service-now.com';
function readCreds() {
  const raw = fs.readFileSync('creds', 'utf8');
  return {
    user: raw.match(/Username\s*-\s*(.+)/i)[1].trim(),
    pass: raw.match(/Password\s*-\s*(.+)/i)[1].trim(),
  };
}

(async () => {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);
  await page.goto(`${BASE}/now/builder/ui/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(5000);
  await page.getByRole('button', { name: 'Create' }).first().click();
  await page.getByText('Create an experience', { exact: true }).waitFor({ timeout: 20000 });
  await page.waitForTimeout(1000);

  const snapshot = await page.locator('body').ariaSnapshot();
  fs.writeFileSync('aria-modal.txt', snapshot);
  console.log(snapshot.slice(0, 4000));

  const inputs = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('input')).map((i) => ({
      type: i.type,
      name: i.name,
      id: i.id,
      placeholder: i.placeholder,
      aria: i.getAttribute('aria-label'),
      visible: !!(i.offsetWidth || i.offsetHeight),
      className: i.className,
    }));
  });
  console.log(JSON.stringify(inputs, null, 2));

  await page.screenshot({ path: 'screenshots/dump-modal.png' });
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
