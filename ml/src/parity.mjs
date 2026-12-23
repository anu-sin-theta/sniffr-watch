import fs from 'node:fs'; import {makePageScorer} from '../models/page.mjs'; import {makeLinkScorer} from '../models/link.mjs';
const J=f=>JSON.parse(fs.readFileSync(f)), B=f=>new Int8Array(fs.readFileSync(f));
const run=(n,f,T)=>{let m=0;const t=performance.now();for(const [a,z] of T)m=Math.max(m,Math.abs(f(...a)-z));console.log(n,'JS vs Python max difference',m.toExponential(1),'| ms each',((performance.now()-t)/T.length).toFixed(3))};
run('page',makePageScorer(J('models/page.json'),B('models/page.bin')),J('data/page_parity.json').map(r=>[[r.bag,r.f],r.z]));
run('link',makeLinkScorer(J('models/link.json'),B('models/link.bin')),J('data/link_parity.json').map(([h,z])=>[[h],z]));
