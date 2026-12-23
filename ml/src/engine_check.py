"""Dump captured real pages (host + browser-style facts) so test/falsealarms.mjs can run the real extension logic on them."""
import sys,gzip,json; sys.path.insert(0,'src')
from joblib import Parallel,delayed; from selectolax.lexbor import LexborHTMLParser as H; from page_feat import extract
def one(f):
    o=[]
    for l in gzip.open(f'data/safe/{f}.jsonl.gz','rt'):
        r=json.loads(l)
        if r.get('status')!=200: continue
        x=extract(r['url'],r['html'])
        if not x or x['n_text']<40: continue
        t=H(r['html']); A=lambda n,k:n.attributes.get(k) or ''
        o.append(dict(kind=r['kind'],set='indian' if 'indian' in f else 'web',page=dict(url=r['url'],title=x['title'],text=x['text'],inputs=[[A(i,'type').lower(),' '.join(A(i,k) for k in('name','id','placeholder','autocomplete','aria-label'))] for i in t.css('input,select,textarea')],actions=[A(q,'action') for q in t.css('form')],links=[A(q,'href') for q in t.css('a[href]')],icons=[A(q,'href') for q in t.css('link[rel*=icon]')],refresh=bool(x['f'][17]),noindex=bool(x['f'][22]))))
    return o
json.dump(sum(Parallel(6)(delayed(one)(f) for f in('v2_0','v2_1','v2_2','train0','train1','v2_indian')),[]),open('data/engine_check.json','w'))
