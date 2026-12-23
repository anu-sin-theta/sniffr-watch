import sys,pickle,json,subprocess; sys.path.insert(0,'src')
import numpy as np; from dom import PSL; from feat import *; P=PSL(); D=pickle.load(open('data/link.pkl','rb'))
src=open('src/link_train.py').read(); exec('import re\n'+src[src.index("BR='"):src.index("rs={k")]); m=pickle.load(open('data/link_models.pkl','rb'))[1][1]
w=m.coef_.ravel(); s=np.quantile(np.abs(w),.9995)/127; q=np.clip(np.round(w/s),-127,127).astype(np.int8); q.tofile('models/link.bin'); b=float(m.intercept_[0])
from page_feat import OWN
TOP={l.strip().split(',')[1] for i,l in enumerate(open('data/lists/tranco.csv')) if i<2000}
OWNED=set().union(*OWN.values())-{'bank.in','windows.net','sharepoint.com'}
OWNED|={h for h in D['indian']}                      # curated genuine Indian sites, so the Indian check below is no longer independent
base=rule
def rule(h):                                          # a brand's own domain, or a top-2000 site, is not impersonation
    r=P.reg(h,P.icann); return 0.0 if not P.shared(h) and (r in OWNED or r in TOP) else base(h)
allow=sorted(OWNED|{d for d in TOP if not P.shared(d) and P.reg(d,P.icann)==d})
K=('pos_te','neg_te_tranco','neg_te_web','live','indian'); X={k:hashed([mark(h,P) for h in D[k]]) for k in K}
full={k:m.decision_function(X[k]) for k in K}; qs={k:X[k]@(q*s)+b for k in K}; rs={k:np.array([rule(h) for h in D[k]],float) for k in K}
N=D['neg_te_tranco']+D['neg_te_web']; idx=np.random.RandomState(0).permutation(len(N)); cal,ev=idx[::2],idx[1::2]; n=lambda z:np.r_[z['neg_te_tranco'],z['neg_te_web']]
def th(z,f): c=np.sort(n(z)[cal])[::-1]; return float(c[int(f*len(c))])
for nm,z in(('full',full),('int8',qs)): print(nm,'alone at 0.1pct: live %.1f%% heldout %.1f%%'%tuple(100*(z[k]>th(z,.001)).mean() for k in('live','pos_te')))
out={}; set_allow=set(allow)
for lvl,f in(('high',.001),('medium',.01)):
    tr,tm=th(rs,f/2),th(qs,f/2); al={k:np.array([(not P.shared(h)) and P.reg(h,P.icann) in set_allow for h in D[k]]) for k in K}; fl={k:((rs[k]>tr)|(qs[k]>tm))&~al[k] for k in K}; out[lvl]={'rule':tr,'model':tm}
    print(f"{lvl}: rules>{tr} OR model>{tm:.2f} | false alarms {n(fl)[ev].mean():.3%} | held-out {fl['pos_te'].mean():.1%} | live {fl['live'].mean():.1%} | Indian genuine sites flagged {int(fl['indian'].sum())}/{len(D['indian'])}",[h for h,z in zip(D['indian'],fl['indian']) if z])
json.dump({'bits':BITS,'ngrams':[2,3,4,5],'scale':float(s),'bias':b,'thresholds':out,'allow':allow,'brands':BR,'words':W.pattern,'risky_tlds':T.pattern},open('models/link.json','w'),indent=1)
t=D['live'][:300]+D['neg_te_web'][:300]; Z=hashed([mark(h,P) for h in t])@(q*s)+b; json.dump([[mark(h,P),float(z)] for h,z in zip(t,Z)],open('data/link_parity.json','w'))
