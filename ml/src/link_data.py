"""Build host-level train/test sets, split by registrable domain so no test site was seen in training."""
import sys,re,random,hashlib,pickle; sys.path.insert(0,'src')
import pyarrow.parquet as pq
from dom import PSL; P=PSL(); random.seed(3)
HOST=re.compile(r'^[a-z0-9_.-]+\.[a-z0-9-]{2,}$')
def host(u):
    h=str(u).strip().lower().split('://')[-1]; h=re.split(r'[/?#:]',h)[0].split('@')[-1].strip('.')
    h=h[4:] if h.startswith('www.') else h
    return h if HOST.match(h) and not re.fullmatch(r'[\d.]+',h) else None
ph={host(x) for x in open('data/lists/phishdb.txt')}-{None}
live={host(x) for x in open('data/lists/phishunt_1223.txt')}-{None}
tr=[host(l.split(',')[1]) for l in open('data/lists/tranco.csv')]; rank={d:i for i,d in enumerate(tr) if d}
fed=pq.read_table('data/fed/train.parquet',columns=['url','label']).to_pydict()
fp,fn=set(),set()
for u,l in zip(fed['url'],fed['label']):
    h=host(u)
    if h: (fp if int(l) else fn).add(h)
ind={host(d) for d in open('src/indian_sites.txt').read().split()}
print('phishdb',len(ph),'live',len(live),'tranco',len(rank),'fed scam',len(fp),'fed safe',len(fn))
R=lambda h:h if P.shared(h) else P.reg(h)        # shared hosting: each customer site is its own entity
liveR={R(h) for h in live}; indR={P.reg(h) for h in ind}; badR={R(h) for h in ph|live|fp}
def test(r): return int(hashlib.md5((r or '').encode()).hexdigest(),16)%10==0
# fed has a source with no stated licence, so it is used for testing only and never for training
pos={h for h in ph if R(h) not in liveR and h not in rank}
neg={h for h in rank if R(h) not in badR and P.reg(h) not in indR}; web={h for h in fn if h not in rank and R(h) not in badR and P.reg(h) not in indR}
D={'pos_tr':[],'pos_te':[],'neg_tr':[],'neg_te_tranco':[],'neg_te_web':[]}
for h in pos: D['pos_te' if test(R(h)) else 'pos_tr'].append(h)
for h in neg:
    D['neg_te_tranco' if test(R(h)) else 'neg_tr'].append(h)
trR={R(h) for h in D['neg_tr']}; D['neg_te_web']=[h for h in web if R(h) not in trR]
for k in D: D[k].sort(); random.shuffle(D[k])
D['live']=sorted(h for h in live if h not in rank); D['live_shared']=[h for h in D['live'] if P.shared(h)]; D['indian']=sorted(ind)
print({k:len(v) for k,v in D.items()})
f=lambda L:round(sum(h.count('.')>1 for h in L)/len(L),2); print('share with subdomain',{k:f(v) for k,v in D.items()})
pickle.dump(D,open('data/link.pkl','wb'))
