// Makes dist/chrome and dist/firefox, plus a zip of each for the stores.
// SNIFFR_FEED=http://localhost:8123/v1/ npm run build   points it at a local list for testing.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
// The source folder has no manifest.json on purpose: loaded as it is, it would be missing its models and check nothing.
const base = JSON.parse(fs.readFileSync('extension/manifest.base.json', 'utf8')), { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const targets = {
  chrome: { minimum_chrome_version: '120', background: { service_worker: 'background.js', type: 'module' } },
  firefox: {
    background: { scripts: ['background.js'], type: 'module' },
    browser_specific_settings: {
      gecko: { id: 'sniffr-watch@anu-sin-theta.github.io', strict_min_version: '140.0', data_collection_permissions: { required: ['none'], optional: ['browsingActivity', 'websiteContent'] } },
      gecko_android: { strict_min_version: '142.0' },
    },
  },
};
const dist = process.env.DIST || 'dist';
for (const [name, extra] of Object.entries(targets)) {
  const out = `${dist}/${name}`;
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync('extension', out, { recursive: true, filter: (f) => !/icon(-small)?\.svg$|\.DS_Store$|manifest\.base\.json$/.test(f) });
  for (const f of ['link.json', 'link.bin', 'page.json', 'page.bin', 'brands.json']) fs.copyFileSync(`ml/models/${f}`, `${out}/data/${f}`);
  fs.writeFileSync(`${out}/manifest.json`, JSON.stringify({ ...base, version, ...extra }, null, 2));
  if (process.env.SNIFFR_FEED) { const c = `${out}/config.js`; fs.writeFileSync(c, fs.readFileSync(c, 'utf8').replace(/FEED = '.*?'/, `FEED = '${process.env.SNIFFR_FEED}'`)); }
  const zip = `sniffr-watch-${name}-${version}.zip`;
  fs.rmSync(`${dist}/${zip}`, { force: true });
  execFileSync('zip', ['-qrX', `../${zip}`, '.'], { cwd: out });
  console.log(name, (fs.statSync(`${dist}/${zip}`).size / 1024).toFixed(0), 'KB');
}
