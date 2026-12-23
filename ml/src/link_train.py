import sys,pickle,random,re,time; sys.path.insert(0,'src')
import numpy as np; from joblib import Parallel,delayed
from sklearn.linear_model import SGDClassifier
from dom import PSL; from feat import *; P=PSL(); random.seed(5); D=pickle.load(open('data/link.pkl','rb'))
t0=time.time(); pos=D['pos_tr'][:300000]; neg=D['neg_tr'][:400000]
SUB='login account accounts secure mail app my m shop store support help auth sso id portal online netbanking retail pay payments api blog news docs cdn admin web dashboard customer services en in dev static'.split()
aug=[random.choice(SUB)+'.'+h for h in D['neg_tr'][400000:520000] if h.count('.')==1]; neg=neg+aug
print('real safe shared-host examples in train',sum(P.shared(h) for h in neg),'| synthetic safe subdomains',len(aug))
S=pos+neg; y=np.r_[np.ones(len(pos)),np.zeros(len(neg))]
g=np.array([0 if P.shared(h) else 1+(h!=P.reg(h)) for h in S]); w=np.ones(len(S))
tgt={0:.25,1:.45,2:.30}           # same mix of host shapes for both classes
for c in(0,1):
    for k in tgt: m=(y==c)&(g==k); w[m]=tgt[k]/max(m.sum(),1)
w*=len(S)/w.sum(); w=np.minimum(w,20)
X=hashed([mark(h,P) for h in S]); print('features',X.shape,round(time.time()-t0),'s')
te={k:hashed([mark(h,P) for h in D[k]]) for k in('pos_te','neg_te_tranco','neg_te_web','live')}
def fit(a):
    m=SGDClassifier(loss='log_loss',alpha=a,max_iter=8,tol=None,average=True,random_state=0).fit(X,y,sample_weight=w); return a,m
# --- simple rules baseline: brand word on a domain the brand does not own, plus login words / risky endings
BR='paypal microsoft office365 outlook google facebook instagram whatsapp telegram netflix amazon apple icloud coinbase binance metamask ledger trezor dhl usps fedex ups hsbc chase wellsfargo citi santander sbi hdfc icici axisbank paytm phonepe steam roblox discord linkedin docusign adobe dropbox bet365 kucoin kraken opensea uniswap trustwallet'.split()
W=re.compile(r'login|signin|secure|verify|account|update|wallet|support|kyc|bonus|claim|airdrop|auth'); T=re.compile(r'\.(top|xyz|icu|cc|click|shop|live|online|site|club|vip|buzz|cfd|sbs|cyou)$')
def rule(h): z=h.replace('-','').replace('0','o').replace('1','l'); return 2*any(b in z for b in BR)+bool(W.search(h))+bool(T.search(h))+(h.count('-')>1)+.5*P.shared(h)
rs={k:np.array([rule(h) for h in D[k]]) for k in te}
def show(name,s):
    n=np.r_[s['neg_te_tranco'],s['neg_te_web']]; idx=np.random.RandomState(0).permutation(len(n)); cal,ev=n[idx[::2]],n[idx[1::2]]; out=[name]
    for f in(.001,.01):
        c=np.sort(cal)[::-1]; th=c[int(f*len(c))]; hit=lambda k,m=None:(s[k]>th)[m if m is not None else slice(None)].mean()
        sh=np.array([P.shared(h) for h in D['live']]); bare=np.array([h==P.reg(h) for h in D['live']])
        out.append(f"\n   at {f:.1%} target: false alarms {np.mean(ev>th):.2%} | held-out scams {hit('pos_te'):.1%} | LIVE scams {hit('live'):.1%} (own domain {hit('live',~sh):.1%}, plain domain {hit('live',bare):.1%}, free hosting {hit('live',sh):.1%})")
    print(*out)
show('RULES',rs)
M=Parallel(3)(delayed(fit)(a) for a in(1e-6,3e-7,1e-7))
for a,m in M: show(f'MODEL alpha={a}',{k:m.decision_function(v) for k,v in te.items()})
pickle.dump(M,open('data/link_models.pkl','wb')); print(round(time.time()-t0),'s')
