// Refreshes extension/data/psl.json from the Public Suffix List and feed/open.txt. node scripts/data.mjs [local copy]
import fs from 'node:fs'; import { domainToASCII } from 'node:url';
const text = process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : await (await fetch('https://publicsuffix.org/list/public_suffix_list.dat')).text();
const [a, b] = text.split('===BEGIN PRIVATE DOMAINS===');
const rules = (t) => t.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//') && !l.startsWith('!')).map((l) => (l.startsWith('*.') ? '*.' + domainToASCII(l.slice(2)) : domainToASCII(l)));
const open = fs.readFileSync('feed/open.txt', 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
fs.writeFileSync('extension/data/psl.json', JSON.stringify({ license: 'Public Suffix List, MPL-2.0, https://publicsuffix.org', icann: rules(a), shared: [...new Set([...rules(b), ...open])] }));
