import sys,re,glob,pickle,collections,hashlib; sys.path.insert(0,'src')
import pyarrow.parquet as pq; from joblib import Parallel,delayed
JUNK=re.compile(r'barracuda|problem with the requested link|^index of|^error|^429|^40\d|^50\d|just a moment|один момент|service unavailable|safe redirecting|переадресац|not acceptable|not found|suspended|forbidden|access denied|sharing link validation|attention required|default web ?page|apache2|welcome to nginx|domain.*(sale|parked)|coming soon|page unavailable|deceptive|blocked|expired',re.I)
def part(f):
    from page_feat import extract,reg
    top={l.strip().split(',')[1] for i,l in enumerate(open('data/lists/tranco.csv')) if i<20000}; o=[];c=collections.Counter(); seen=collections.Counter()
    for b in pq.ParquetFile(f).iter_batches(500,columns=['url','final_url','title','html','http_status']):
        for r in b.to_pylist():
            c['all']+=1
            if r['http_status']!=200 or not r['html']: c['status']+=1; continue
            if JUNK.search((r['title'] or '').strip()): c['junk title']+=1; continue
            u=r['final_url'] or r['url']
            try: d,h=reg(u)
            except ValueError: continue
            from page_feat import P
            if d in top and not P.shared(h): c['landed on big real site']+=1; continue
            k=(h,(r['title'] or '')[:60]); seen[k]+=1
            if seen[k]>3: c['repeat']+=1; continue
            try: x=extract(u,r['html'])
            except Exception: x=None
            if not x: c['parse']+=1; continue
            if x['n_text']<40 and x['f'][7]==0: c['empty']+=1; continue
            if JUNK.search(x['text'][:150]): c['junk text']+=1; continue
            o.append(x)
    return o,c
if __name__=='__main__':
    R=Parallel(6)(delayed(part)(f) for f in sorted(glob.glob('data/snap/*.parquet'))); X=[x for o,_ in R for x in o]; print(sum((c for _,c in R),collections.Counter())); print('kept',len(X),'domains',len({x['dom'] for x in X}))
    print('distinct titles',len({x['title'] for x in X}),collections.Counter(x['title'][:50] for x in X).most_common(25)); pickle.dump(X,open('data/page_scam.pkl','wb'))
