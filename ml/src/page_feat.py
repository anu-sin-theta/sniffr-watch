"""Turn page HTML + address into features. Same code for scam and safe pages. HTML is only parsed, never run."""
import re,sys; sys.path.insert(0,'src')
from urllib.parse import urlsplit,urljoin
from selectolax.lexbor import LexborHTMLParser as HTMLParser
from dom import PSL; P=PSL()
OWN={'paypal':'paypal.com paypalobjects.com','microsoft':'microsoft.com live.com office.com microsoftonline.com outlook.com sharepoint.com windows.net azure.com msn.com bing.com','office365':'office.com microsoft.com microsoftonline.com','outlook':'outlook.com live.com microsoft.com office.com','google':'google.com gmail.com youtube.com google.co.in withgoogle.com','gmail':'google.com gmail.com','facebook':'facebook.com fb.com meta.com messenger.com','instagram':'instagram.com','whatsapp':'whatsapp.com','telegram':'telegram.org t.me','netflix':'netflix.com','amazon':'amazon.com amazon.in amazon.co.uk amazon.de aws.amazon.com','apple':'apple.com icloud.com','icloud':'icloud.com apple.com','coinbase':'coinbase.com','binance':'binance.com','metamask':'metamask.io','ledger':'ledger.com','trezor':'trezor.io','dhl':'dhl.com dhl.de','usps':'usps.com','fedex':'fedex.com','docusign':'docusign.com docusign.net','adobe':'adobe.com','dropbox':'dropbox.com','linkedin':'linkedin.com','steam':'steampowered.com steamcommunity.com','roblox':'roblox.com','booking':'booking.com','hsbc':'hsbc.com hsbc.co.in hsbc.co.uk','sbi':'sbi.co.in onlinesbi.sbi bank.in','state bank of india':'sbi.co.in onlinesbi.sbi bank.in','hdfc':'hdfcbank.com hdfc.com bank.in','icici':'icicibank.com bank.in','axis bank':'axisbank.com axisbank.co.in bank.in','kotak':'kotak.com kotak.bank.in bank.in','paytm':'paytm.com','phonepe':'phonepe.com','aadhaar':'uidai.gov.in','myntra':'myntra.com','flipkart':'flipkart.com','mygov':'my.gov.au mygov.in','bankid':'bankid.com'}
OWN={k:set(v.split()) for k,v in OWN.items()}
BRE={k:re.compile(r'(?<![a-z])'+re.escape(k)+r'(?![a-z])',re.I) for k in OWN}
SECRET=re.compile(r'otp|one.?time|cvv|cvc|card.?(num|no)|expir|\bpin\b|mpin|upi|ssn|aadhaar|\bpan\b|seed|phrase|private.?key|recovery|passcode',re.I)
NAMES='brand_title_mismatch brand_text_mismatch brand_matches_domain password email_in tel_in secret_in n_inputs n_forms form_offsite form_noaction form_mail pct_links_off pct_links_dead n_links links_to_brand favicon_off meta_refresh hidden_in ip_host shared_host short_text noindex'.split()
def reg(u):
    h=(urlsplit(u).hostname or '').lower(); return (P.reg(h,P.icann) or h),h
def words(s): return re.findall(r'[^\W\d_]{2,}',s.lower())
def extract(url,html):
    html=re.sub(r'(?is)<(script|style|noscript|svg|template)\b.*?</\1\s*>',' ',html[:4000000])[:400000]; t=HTMLParser(html)
    if t.body is None: return None
    dom,h=reg(url); title=(t.css_first('title').text() if t.css_first('title') else '')[:200]
    A=lambda n,k:(n.attributes.get(k) or '')
    icons=[A(n,'href') for n in t.css('link[rel*=icon]')]; metas=t.css('meta')
    inp=t.css('input,select,textarea'); forms=t.css('form'); links=[A(a,'href') for a in t.css('a[href]')]
    ty=[A(i,'type').lower() for i in inp]; nm=[' '.join(A(i,k) for k in('name','id','placeholder','autocomplete','aria-label')) for i in inp]
    acts=[A(f,'action') for f in forms]
    t.strip_tags(['script','style','noscript','svg','template']); text=re.sub(r'\s+',' ',t.body.text(separator=' ') if t.body else '')[:6000]
    def off(u):
        try: r=reg(urljoin(url,u))[0]
        except ValueError: return False
        return bool(r) and r!=dom and u.startswith(('http','//'))
    bt=[b for b in OWN if BRE[b].search(title)]; bx=[b for b in OWN if BRE[b].search(text[:1500])]; own=lambda b:dom in OWN[b] or dom.split('.')[0]==b
    ld=[]
    for l in links[:300]:
        try:
            if l.startswith(('http','//')): ld.append(reg(urljoin(url,l))[0])
        except ValueError: pass
    n=max(len(links),1); vis=[x for x in ty if x!='hidden']
    F=[any(not own(b) for b in bt),any(not own(b) for b in bx),any(own(b) for b in bt+bx),'password' in ty,any('mail' in a+b.lower() for a,b in zip(ty,nm)),'tel' in ty,any(SECRET.search(b) for a,b in zip(ty,nm) if a!='hidden'),min(len(vis),30),min(len(forms),10),any(off(a) for a in acts),any(a.strip() in('','#') for a in acts),any(a.startswith('mailto') for a in acts),sum(off(l) for l in links)/n,sum(l.strip() in('','#','javascript:void(0)','javascript:;') for l in links)/n,min(len(links),200),any(d in OWN[b] and d!=dom for b in set(bt+bx) for d in ld),any(off(i) for i in icons),any(A(m,'http-equiv').lower()=='refresh' for m in metas),min(ty.count('hidden'),20),bool(re.fullmatch(r'[\d.]+',h)),P.shared(h),len(text)<200,any('noindex' in A(m,'content').lower() for m in metas)]
    lab=' '.join(x for a,x in zip(ty,nm) if a!='hidden')
    return dict(url=url,dom=dom,host=h,title=title,text=text,labels=lab[:500],f=[float(x) for x in F],n_text=len(text))
