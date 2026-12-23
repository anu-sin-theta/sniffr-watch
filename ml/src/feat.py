"""Character n-gram hashing for hostnames. Simple FNV-1a so the browser version can match it exactly."""
import numpy as np, scipy.sparse as sp
BITS=18
def mark(h,P):
    r=P.reg(h) or h; sub=h[:-len(r)-1] if len(h)>len(r) else ''
    return '^'+(sub+'|' if sub else '')+r+'$'
def hashed(strs,ns=(2,3,4,5),bits=BITS):
    b=[s.encode('ascii','replace') for s in strs]; L=np.array([len(x) for x in b]); buf=np.frombuffer(b''.join(b),np.uint8).astype(np.uint32); row=np.repeat(np.arange(len(b)),L)
    R,C=[],[]
    for n in ns:
        m=len(buf)-n+1; h=np.full(m,2166136261^n,np.uint32)
        for k in range(n): h=(h^buf[k:k+m])*np.uint32(16777619)
        h^=h>>np.uint32(15); ok=row[:m]==row[n-1:n-1+m]; R.append(row[:m][ok]); C.append((h&np.uint32((1<<bits)-1))[ok])
    X=sp.csr_matrix((np.ones(sum(map(len,R)),np.float32),(np.concatenate(R),np.concatenate(C))),shape=(len(b),1<<bits)); X.data[:]=1
    nrm=np.sqrt(np.asarray(X.sum(1)).ravel()); return sp.diags(1/np.maximum(nrm,1)).dot(X).tocsr().astype(np.float32)
