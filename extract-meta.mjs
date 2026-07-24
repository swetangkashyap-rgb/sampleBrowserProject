import fs from 'fs';

function extract(file) {
  const html = fs.readFileSync(file, 'utf8');
  console.log('\nFILE', file, 'len', html.length);
  const m1 = html.match(/window\.__initialRoutePayload = JSON\.parse\('([\s\S]*?)'\);/);
  if (m1) {
    const raw = m1[1]
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\\//g, '/');
    console.log('payload:', raw.slice(0, 800));
  } else console.log('no payload');
  const m2 = html.match(/window\.pageMeta = (\{.*?\});/);
  console.log('pageMeta:', m2 ? m2[1] : 'MISSING');
  const m3 = html.match(/transaction_source = '([^']+)'/);
  console.log('txn:', m3 ? m3[1] : 'MISSING');
  const m4 = html.match(/pageRegistryId[^,]*/);
  console.log('registry hint:', m4 ? m4[0] : 'none');
}

extract('pod3-home.html');
extract('sow-home.html');
