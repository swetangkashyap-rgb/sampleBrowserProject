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

async function dump(page, pathName, file) {
  await page.goto(`${BASE}${pathName}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(4000);
  const html = await page.content();
  fs.writeFileSync(file, html);
  const payload = await page.evaluate(() => {
    const scripts = Array.from(document.scripts).map((s) => s.textContent || '');
    return scripts.filter((t) => t.includes('__initialRoutePayload') || t.includes('app_config') || t.includes('route')).join('\n---\n').slice(0, 5000);
  });
  console.log('\n====', pathName, '====\n', payload.slice(0, 3000));
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(4000);

  await dump(page, '/now/pod-3/home', 'pod3-home.html');
  await dump(page, '/now/sow/home', 'sow-home.html');
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
