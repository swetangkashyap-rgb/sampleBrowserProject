import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE = 'https://dev311475.service-now.com';
const SCREEN_DIR = path.join(process.cwd(), 'screenshots');
fs.mkdirSync(SCREEN_DIR, { recursive: true });

function readCreds() {
  const raw = fs.readFileSync('creds', 'utf8');
  return {
    user: raw.match(/Username\s*-\s*(.+)/i)[1].trim(),
    pass: raw.match(/Password\s*-\s*(.+)/i)[1].trim(),
  };
}

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: false, slowMo: 20 });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const interesting = [];

  page.on('response', async (res) => {
    const url = res.url();
    if (
      url.includes('pod-3') ||
      url.includes('ux_page') ||
      url.includes('ux-') ||
      url.includes('/api/now/ui/') ||
      url.includes('experience') ||
      url.includes('app_config') ||
      url.includes('macroponent')
    ) {
      let body = '';
      try {
        body = (await res.text()).slice(0, 500);
      } catch {}
      interesting.push({ status: res.status(), url: url.slice(0, 200), body });
    }
  });

  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(5000);

  interesting.length = 0;
  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'networkidle', timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(5000);
  await page.screenshot({ path: path.join(SCREEN_DIR, 'debug-404.png') });
  console.log('body', (await page.locator('body').innerText()).slice(0, 500));
  console.log('interesting responses:', interesting.length);
  for (const r of interesting.slice(0, 40)) {
    console.log('\n', r.status, r.url);
    console.log(r.body.slice(0, 300));
  }
  fs.writeFileSync('debug-404-network.json', JSON.stringify(interesting, null, 2));

  // Also compare SOW load
  interesting.length = 0;
  await page.goto(`${BASE}/now/sow/home`, { waitUntil: 'networkidle', timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(3000);
  fs.writeFileSync('debug-sow-network.json', JSON.stringify(interesting, null, 2));
  console.log('\nSOW interesting', interesting.length);

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
