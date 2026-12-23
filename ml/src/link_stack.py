import sys,pickle,random,re,time; sys.path.insert(0,'src')
import numpy as np,lightgbm as lgb
from dom import PSL; from feat import *; P=PSL(); D=pickle.load(open('data/link.pkl','rb')); random.seed(9); t0=time.time()
src=open('src/link_train.py').read(); exec(src[src.index("BR='"):src.index("rs={k")]); lin=pickle.load(open('data/link_models.pkl','rb'))[1][1]
def norm(h): return h.replace('0','o').replace('1','l').replace('3','e').replace('5','s')
BL=BR
def f2(H,s):
    o=[]
    for h,sc in zip(H,s):
        r=P.reg(h) or h; lab=r.split('.')[0]; sub=h[:-len(r)-1] if len(h)>len(r) else ''; z=norm(h.replace('-','')); L=len(h); dg=sum(c.isdigit() for c in h)
        p=np.array(list(__import__('collections').Counter(lab).values()))/len(lab)
        o.append((sc,sum(b in z for b in BL),any(b in norm(sub.replace('-','')) for b in BL),any(lab==b for b in BL),bool(W.search(h)),bool(T.search(h)),P.shared(h),h.count('.'),h.count('-'),L,len(lab),dg/L,-(p*np.log2(p)).sum(),len(r)-len(lab),any(re.search(r'[bcdfghjklmnpqrstvwxz]{5,}',x) is not None for x in[lab])))
    return np.array(o,np.float32)
def feats(H): return f2(H,lin.decision_function(hashed([mark(h,P) for h in H])))
SUB='login account accounts secure mail app my m shop store support help auth sso id portal online netbanking retail pay payments api blog news docs cdn admin web dashboard customer services en in dev static'.split()
pos=D['pos_tr'][300000:420000]; neg=D['neg_tr'][520000:690000]; neg+=[random.choice(SUB)+'.'+h for h in D['neg_tr'][690000:740000] if h.count('.')==1]
S=pos+neg; y=np.r_[np.ones(len(pos)),np.zeros(len(neg))]; F=feats(S)
sh=np.array([0 if P.shared(h) else 1+(h!=P.reg(h)) for h in S]); w=np.ones(len(S))
for c in(0,1):
    for k,v in{0:.25,1:.45,2:.30}.items(): m=(y==c)&(sh==k); w[m]=v/max(m.sum(),1)
w=np.minimum(w*len(S)/w.sum(),20)
g=lgb.LGBMClassifier(n_estimators=250,num_leaves=31,learning_rate=.06,min_child_samples=200,n_jobs=6,verbose=-1).fit(F,y,sample_weight=w)
K=('pos_te','neg_te_tranco','neg_te_web','live'); TF={k:feats(D[k]) for k in K}
lr={k:TF[k][:,0] for k in K}; st={k:g.predict(TF[k],raw_score=True) for k in K}; rs={k:np.array([rule(h) for h in D[k]],float) for k in K}
n=lambda s:np.r_[s['neg_te_tranco'],s['neg_te_web']]; N=D['neg_te_tranco']+D['neg_te_web']; nsh=np.array([P.shared(h) for h in N]); idx=np.random.RandomState(0).permutation(len(N)); cal,ev=idx[::2],idx[1::2]
lsh=np.array([P.shared(h) for h in D['live']]); print('safe free-hosting sites in test',nsh[ev].sum())
def th(s,f): c=np.sort(n(s)[cal])[::-1]; return c[int(f*len(c))]
def rep(name,flag):
    v=n(flag); print(f"{name:26s} false alarms {v[ev].mean():.2%} (free hosting {v[ev][nsh[ev]].mean():.1%}) | held-out {flag['pos_te'].mean():.1%} | live {flag['live'].mean():.1%} own {flag['live'][~lsh].mean():.1%} free {flag['live'][lsh].mean():.1%}")
for f in(.001,.005,.01):
    print('target',f); T1=lambda s,f:{k:s[k]>th(s,f) for k in K}
    rep('rules',T1(rs,f)); rep('model',T1(lr,f)); rep('stack',T1(st,f)); a,b=T1(rs,f/2),T1(st,f/2); rep('rules OR stack',{k:a[k]|b[k] for k in K})
print('importance',sorted(zip(g.booster_.feature_importance('gain').round().astype(int),'lin brand brandsub islab words tld shared dots hyph len lablen digits entropy tldlen cons'.split()),reverse=True)[:8])
fa=np.where(n(rs)>=3)[0]; print('rule false alarms:',[N[i] for i in fa[:14]])
pickle.dump((g,lin),open('data/link_stack.pkl','wb')); print(round(time.time()-t0),'s')
