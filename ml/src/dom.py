"""Registrable-domain helper using the Public Suffix List."""
class PSL:
    def __init__(s,p='data/lists/psl.dat'):
        s.all=set(); s.icann=set(); priv=False
        for l in open(p,encoding='utf8'):
            if 'BEGIN PRIVATE' in l: priv=True
            l=l.strip()
            if l and not l.startswith('//'):
                s.all.add(l)
                if not priv: s.icann.add(l)
    def reg(s,h,rules=None):
        rules=rules or s.all; p=h.strip('.').split('.')
        for i in range(len(p)):
            if '.'.join(p[i:]) in rules or '*.'+'.'.join(p[i+1:]) in rules: return '.'.join(p[i-1:]) if i else None
        return '.'.join(p[-2:]) if len(p)>1 else None
    def shared(s,h): return s.reg(h)!=s.reg(h,s.icann)
