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

async function main() {
  const { user, pass } = readCreds();
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.locator('#user_name').fill(user);
  await page.locator('#user_password').fill(pass);
  await page.locator('#sysverb_login').click();
  await page.waitForTimeout(4000);

  await page.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(5000);

  const html = await page.content();
  fs.writeFileSync('pod3-home.html', html);
  // Extract script configs / error messages
  const snippets = [];
  const re = /uxf|app_config|route|404|error|page_registry|pod-3|screen/gi;
  const lines = html.split('\n');
  for (const line of lines) {
    if (re.test(line) && line.length < 500) snippets.push(line.trim().slice(0, 300));
  }
  console.log('snippets', snippets.slice(0, 80).join('\n'));

  // Evaluate window state
  const state = await page.evaluate(() => {
    return {
      title: document.title,
      bodyText: document.body?.innerText?.slice(0, 500),
      nowUi: Object.keys(window.nowUiFramework || {}),
      g_application: window.g_application || null,
      snUxf: !!window.snUxf,
      scripts: Array.from(document.scripts)
        .map((s) => s.src || (s.textContent || '').slice(0, 80))
        .slice(0, 30),
    };
  });
  console.log(JSON.stringify(state, null, 2));

  // Console errors
  // already loaded - check again with console listener on fresh load
  await browser.close();

  const browser2 = await chromium.launch({ headless: true });
  const page2 = await browser2.newPage();
  const errors = [];
  page2.on('console', (msg) => {
    if (msg.type() === 'error' || /404|route|fail/i.test(msg.text())) errors.push(msg.type() + ': ' + msg.text());
  });
  page2.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

  await page2.goto(`${BASE}/login.do`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page2.locator('#user_name').fill(user);
  await page2.locator('#user_password').fill(pass);
  await page2.locator('#sysverb_login').click();
  await page2.waitForTimeout(4000);
  await page2.goto(`${BASE}/now/pod-3/home`, { waitUntil: 'networkidle', timeout: 120000 }).catch(() => {});
  await page2.waitForTimeout(5000);
  console.log('ERRORS:\n', errors.slice(0, 40).join('\n'));
  await browser2.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
