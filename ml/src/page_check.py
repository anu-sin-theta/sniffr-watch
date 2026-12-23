import sys,glob,pickle,collections; sys.path.insert(0,'src')
import numpy as np,pyarrow.parquet as pq; from joblib import Parallel,delayed
src=open('src/page_train.py').read(); exec(src[:src.index("fs=[")]); exec(src[src.index("def fnv"):src.index("# group scams")])
UGC='google.com sites.google.com blogspot.com forms.gle github.com githubusercontent.com microsoft.com live.com wordpress.com weebly.com wixsite.com canva.com notion.so dropbox.com t.me telegram.org linktr.ee bit.ly archive.org ipfs.io jotform.com typeform.com hubspot.com mailchimp.com adobe.com zendesk.com'.split()
def real(f):
    from page_feat import extract,reg,P
    top={l.strip().split(',')[1] for i,l in enumerate(open('data/lists/tranco.csv')) if i<5000}; o={}
    for b in pq.ParquetFile(f).iter_batches(500,columns=['url','final_url','title','html','http_status']):
        for r in b.to_pylist():
            if r['http_status']!=200 or not r['html'] or JUNK.search((r['title'] or '').strip()): continue
            try: d,h=reg(r['final_url'] or r['url'])
            except ValueError: continue
            if d not in top or P.shared(h) or (h,r['title']) in o: continue
            x=extract(r['final_url'] or r['url'],r['html'])
            if x and (x['n_text']>=40 or x['f'][7]): o[(h,r['title'])]=x
    return list(o.values())
if __name__=='__main__':
    X=sum(Parallel(6)(delayed(real)(f) for f in sorted(glob.glob('data/snap/*.parquet'))),[]); (m,g,_),_,_,use=pickle.load(open('data/page_models.pkl','rb')); T=json.load(open('models/page.json'))['thresholds']
    sc=lambda X:g.predict(np.c_[m.decision_function(mat(X)),np.array([x['f'] for x in X])[:,use]],raw_score=True)
    cap={}                                      # at most 3 pages per site so one site cannot dominate
    for x in X: cap.setdefault(x['dom'],[]).append(x)
    A=[x for v in cap.values() for x in v[:3]]; B=[x for x in A if x['dom'] not in UGC]
    for n,Z in(('real sites, same 2024 capture (all)',A),('  excluding sites that host user content',B)):
        z=sc(Z); print(n,len(Z),'pages',len({x['dom'] for x in Z}),'sites | flagged high',f"{(z>T['high']).mean():.1%}",'medium',f"{(z>T['medium']).mean():.1%}")
    print([(x['host'],x['title'][:28]) for x,z in zip(B,sc(B)) if z>T['high']][:18])
    I={(x['host'],x['title']):x for f in('indian','v2_indian') for x in load(f'data/safe/{f}.jsonl.gz')}; I=list(I.values()); z=sc(I); print('Indian, both captures',len(I),'pages',len({x['dom'] for x in I}),'sites; flagged high/medium',(z>T['high']).sum(),(z>T['medium']).sum(),[x['host'] for x,k in zip(I,z) if k>T['medium']])
