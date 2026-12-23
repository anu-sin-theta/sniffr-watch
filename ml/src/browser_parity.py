"""Save some pages with the score Python gives them, so test/parity.mjs can check the browser code agrees."""
import sys,gzip,json,itertools; sys.path.insert(0,'src')
import numpy as np,pyarrow.parquet as pq; src=open('src/page_train.py').read(); exec(src[:src.index("fs=[")]); exec(src[src.index("def fnv"):src.index("def mat(")])
M=json.load(open('models/page.json')); w=np.fromfile('models/page.bin',np.int8)
def walk(n,x):
    while isinstance(n,list): n=n[2] if x[n[0]]<=n[1] else n[3]
    return n
P=[(r['url'],r['html']) for r in map(json.loads,itertools.islice(gzip.open('data/safe/v2_0.jsonl.gz','rt'),120))]
P+=[(r['final_url'] or r['url'],r['html']) for r in next(pq.ParquetFile('data/snap/00.parquet').iter_batches(150,columns=['url','final_url','html'])).to_pylist()]
o=[]
for u,h in P:
    x=extract(u,h) if h and len(h)<380000 else None
    if not x: continue
    b=bag(x); f=[w[b].astype(int).sum()*M['scale']/max(len(b),1)**.5+M['bias']]+[x['f'][NAMES.index(n)] for n in M['features'][1:]]; o.append(dict(url=u,html=h,f=f,z=sum(walk(t,f) for t in M['trees'])))
json.dump(o,open('data/browser_parity.json','w')); print(len(o),'pages')
