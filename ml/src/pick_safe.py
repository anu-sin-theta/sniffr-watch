import sys,random; sys.path.insert(0,'src')
from dom import PSL; P=PSL(); random.seed(1)
bad={P.reg(x.strip().split('://')[-1].split('/')[0]) for f in('phishdb','phishunt_1223') for x in open(f'data/lists/{f}.txt') if x.strip()}
ind=open('src/indian_sites.txt').read().split(); bad|={P.reg(d) for d in ind}
T=[l.strip().split(',')[1] for l in open('data/lists/tranco.csv')]
adult=('porn','xxx','sex','xvideo','xnxx','cam','adult','bet','casino','tube','torrent')
ok=lambda d:d not in bad and P.reg(d) not in bad and not any(a in d for a in adult) and not P.shared(d)
g=lambda a,b,n,f=lambda d:True:[d for d in random.sample([d for d in T[a:b] if f(d)],min(n*3,sum(map(f,T[a:b])))) if ok(d)][:n]
L=g(0,3000,1200)+g(3000,50000,1000)+g(50000,1000000,1200)+g(0,1000000,900,lambda d:d.endswith('.in'))
L=list(dict.fromkeys(L)); random.shuffle(L); open('data/safe/train_sites.txt','w').write('\n'.join(L)); print(len(L),len(ind))
