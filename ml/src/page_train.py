import sys,gzip,json,pickle,re,glob,time,collections; sys.path.insert(0,'src')
import numpy as np,scipy.sparse as sp,lightgbm as lgb; from joblib import Parallel,delayed
from sklearn.linear_model import SGDClassifier; from sklearn.model_selection import GroupKFold; from sklearn.metrics import roc_auc_score
from page_feat import extract,words,NAMES; from page_scam import JUNK
t0=time.time(); BITS=16
def load(f):
    o=[];
    try:
        for l in gzip.open(f,'rt'):
            r=json.loads(l)
            if r.get('status')!=200 or JUNK.search((r['title'] or '').strip()): continue
            x=extract(r['url'],r['html'])
            if not x or (x['n_text']<40 and x['f'][7]==0) or JUNK.search(x['text'][:150]): continue
            x['kind']=r['kind']; o.append(x)
    except EOFError: pass
    return o
fs=[f'data/safe/{f}.jsonl.gz' for f in('v2_0','v2_1','v2_2','train0','train1','v2_indian')]
A=Parallel(6)(delayed(load)(f) for f in fs); ind=A[-1]; safe=[]; k=set()
for x in sum(A[:-1],[]):                     # newest capture first, drop repeats
    if (x['host'],x['title']) not in k: k.add((x['host'],x['title'])); safe.append(x)
scam=pickle.load(open('data/page_scam.pkl','rb'))
def fnv(s):
    h=2166136261
    for c in s.encode(): h=((h^c)*16777619)&0xffffffff
    return (h^(h>>15))&((1<<BITS)-1)
def bag(x):
    s=set()
    for pre,t in(('t:',x['title']),('b:',x['text'][:3000]),('i:',x['labels'])):
        w=words(t)[:400]; s|={pre+a for a in w}|{pre+a+'_'+b for a,b in zip(w,w[1:])}
    return sorted({fnv(z) for z in s})
def mat(X):
    B=Parallel(6,batch_size=200)(delayed(bag)(x) for x in X); r=np.repeat(np.arange(len(B)),[len(b) for b in B]); c=np.concatenate([np.array(b,int) for b in B]); d=np.concatenate([np.full(len(b),1/np.sqrt(max(len(b),1))) for b in B]); return sp.csr_matrix((d,(r,c)),shape=(len(B),1<<BITS),dtype=np.float32)
# group scams that share a domain or a page title, so near-copies never sit in both train and test
par={}
def find(a):
    par.setdefault(a,a)
    while par[a]!=a: par[a]=par[par[a]]; a=par[a]
    return a
for x in scam:
    k=x['title'].strip().lower() or x['text'][:60]; par[find('d:'+x['dom']+(x['host'] if x['f'][20] else ''))]=find('k:'+k)
gs=[find('d:'+x['dom']+(x['host'] if x['f'][20] else '')) for x in scam]; cnt=collections.Counter(gs); print('scam campaigns',len(cnt),'largest',cnt.most_common(4))
X=scam+safe; y=np.r_[np.ones(len(scam)),np.zeros(len(safe))]; G=np.array(gs+['s:'+x['dom'] for x in safe]); w=np.r_[[1/np.sqrt(cnt[g]) for g in gs],np.ones(len(safe))]; w[y==1]*=len(safe)/w[y==1].sum()
use=[i for i,n in enumerate(NAMES) if n not in('shared_host','ip_host')]        # safe set has none of these by construction, so they would be a shortcut
F=np.array([x['f'] for x in X])[:,use]; W=mat(X); fi=np.array([x['f'] for x in ind])[:,use]; wi=mat(ind)
print('scam',len(scam),'safe',len(safe),'(login pages',sum(x['kind']=='login' for x in safe),') Indian test pages',len(ind),round(time.time()-t0),'s')
lin=lambda:SGDClassifier(loss='log_loss',alpha=2e-5,max_iter=12,tol=None,average=True,random_state=0); gb=lambda:lgb.LGBMClassifier(n_estimators=120,num_leaves=15,learning_rate=.06,min_child_samples=30,n_jobs=2,verbose=-1)
def fit(tr):
    m=lin().fit(W[tr],y[tr],sample_weight=w[tr]); oof=np.zeros(len(tr))
    for a,b in GroupKFold(4).split(tr,groups=G[tr]): oof[b]=lin().fit(W[tr[a]],y[tr[a]],sample_weight=w[tr[a]]).decision_function(W[tr[b]])
    return m,gb().fit(np.c_[oof,F[tr]],y[tr],sample_weight=w[tr]),gb().fit(F[tr],y[tr],sample_weight=w[tr])
def fold(tr,te):
    m,g,s=fit(tr); a=m.decision_function(W[te]); return te,a,g.predict(np.c_[a,F[te]],raw_score=True),s.predict(F[te],raw_score=True)
P=np.zeros((3,len(X)))
for te,*z in Parallel(5)(delayed(fold)(a,b) for a,b in GroupKFold(5).split(W,y,G)): 
    for i in range(3): P[i][te]=z[i]
c=lambda n:F[:,[NAMES[i] for i in use].index(n)]; ci=lambda n:fi[:,[NAMES[i] for i in use].index(n)]
rule=lambda c:((c('brand_title_mismatch')+c('brand_text_mismatch'))>0)&((c('password')+c('secret_in')+c('email_in'))>0)
sf=y==0; log=np.array([x.get('kind')=='login' for x in X]); pw=c('password')>0; cw=np.r_[[1/cnt[g] for g in gs],np.zeros(len(safe))]; camp=lambda h:(h*cw).sum()/cw.sum()
r=rule(c); print(f"RULE brand mismatch + asks for details: scams {r[~sf].mean():.1%} campaigns {camp(r):.1%} | safe flagged {r[sf].mean():.2%} | safe login pages {r[log].mean():.1%}")
full=fit(np.arange(len(X))); ai=full[0].decision_function(wi); I=[ai,full[1].predict(np.c_[ai,fi],raw_score=True),full[2].predict(fi,raw_score=True)]
for i,n in enumerate(('words only','words+structure','structure only')):
    print(n,f'AUC {roc_auc_score(y,P[i]):.4f}',end='')
    for f in(.002,.01): t=np.sort(P[i][sf])[::-1][int(f*sf.sum())]; h=P[i]>t; print(f"\n   at {f:.1%} false alarms: scam pages {h[~sf].mean():.1%} | campaigns {camp(h):.1%} | with password box {h[~sf&pw].mean():.1%} | safe login flagged {h[log].mean():.1%} | Indian flagged {(I[i]>t).sum()}/{len(ind)}",[x['host'] for x,z in zip(ind,I[i]) if z>t][:6],end='')
    print()
print('gain',sorted(zip(full[1].booster_.feature_importance('gain').round().astype(int).tolist(),['words']+[NAMES[i] for i in use]),reverse=True)[:9])
i=np.argsort(-np.where(sf,P[1],-99))[:12]; print('worst safe:',[(X[j]['host'],X[j]['title'][:30]) for j in i])
TRUST=re.compile(r'(\.bank\.in|\.gov\.in|\.nic\.in)$')
# --- export: int8 word weights + small tree list, then re-score everything with the exported form
def export(t_hi,t_md):
    m,g,_=full; w8=m.coef_.ravel(); s8=np.quantile(np.abs(w8),.9995)/127; q=np.clip(np.round(w8/s8),-127,127).astype(np.int8); q.tofile('models/page.bin')
    def node(n): return round(n['leaf_value'],5) if 'leaf_value' in n else [n['split_feature'],float(n['threshold']),node(n['left_child']),node(n['right_child'])]
    tr=[node(t['tree_structure']) for t in g.booster_.dump_model()['tree_info']]
    json.dump({'bits':BITS,'scale':float(s8),'bias':float(m.intercept_[0]),'features':['words']+[NAMES[i] for i in use],'trees':tr,'thresholds':{'high':t_hi,'medium':t_md}},open('models/page.json','w'))
    a=np.asarray(W@(q*s8)).ravel()+m.intercept_[0]
    d=np.abs(g.predict(np.c_[a,F],raw_score=True)-g.predict(np.c_[m.decision_function(W),F],raw_score=True)); print('int8 vs full: median score change',round(float(np.median(d)),4))
    ii=np.r_[:300,len(scam):len(scam)+300]; json.dump([{'bag':bag(X[i]),'f':F[i].tolist(),'z':float(g.predict(np.r_[a[i],F[i]][None],raw_score=True)[0])} for i in ii],open('data/page_parity.json','w'))
th=lambda f:float(np.sort(P[1][sf])[::-1][int(f*sf.sum())]); export(th(.002),th(.01))
fl=I[1]>th(.01); print('Indian flagged after trusting .bank.in/.gov.in/.nic.in:',sum(bool(z) and not TRUST.search(x['host']) for x,z in zip(ind,fl)),'of',len(ind))
pickle.dump((full,P,y,use),open('data/page_models.pkl','wb')); print(round(time.time()-t0),'s')
