import numpy as np, trimesh, json, re
from scipy.io import wavfile
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt, binary_erosion
R='/Users/benim/the-last-game/'
N=9000; rng=np.random.default_rng(3)
def shell(fill):
    return fill & ~binary_erosion(fill)
# --- carrot: rasterise the brand mark's three paths, inflate them
def bez(p,q,r,s,n=40):
    t=np.linspace(0,1,n)[:,None]; return (1-t)**3*p+3*(1-t)**2*t*q+3*(1-t)*t*t*r+t**3*s
def path(d):
    k=[float(x) for x in re.findall(r'-?[\d.]+',d)]; k=np.array(k).reshape(-1,2); cur=k[0]; o=[]
    for i in range(1,len(k),3): o.append(bez(cur,k[i],k[i+1],k[i+2])); cur=k[i+2]
    return np.concatenate(o)
P=["M32 49 C32 36 68 36 68 49 C68 66 57 89 52.5 98.5 C51.5 100.6 48.5 100.6 47.5 98.5 C43 89 32 66 32 49",
"M47.5 34.5 C37 27 34 13 39 1 C49 9 53 23 47.5 34.5","M52.5 34.5 C51 24 57 14 68 10 C71 21 64 31 52.5 34.5"]
from matplotlib.path import Path as MP
def carrot(res):
    a=np.deg2rad(32); c,s=np.cos(a),np.sin(a); pts=[]
    xs=np.arange(25,76,res); ys=np.arange(-1,103,res); X,Y=np.meshgrid(xs,ys)
    Z=np.arange(-20,20.01,res)
    for i,d in enumerate(P):
        m=MP(path(d)).contains_points(np.c_[X.ravel(),Y.ravel()]).reshape(X.shape)
        dt=distance_transform_edt(np.pad(m,1))[1:-1,1:-1]*res
        w=18 if i==0 else 6
        dd=np.clip(dt/w,0,1); h=(w if i==0 else 5)*np.sqrt(np.clip(1-(1-dd)**2,0,1))
        f=m[None]&(np.abs(Z)[:,None,None]<=h[None])
        sh=shell(np.pad(f,1))[1:-1,1:-1,1:-1]
        k=np.argwhere(sh); x=xs[k[:,2]]-50; y=ys[k[:,1]]-52; z=Z[k[:,0]]
        pts.append(np.c_[x,-y,z,np.full(len(k),i)])
    return np.concatenate(pts)
def fit(fn,lo,hi):
    for _ in range(18):
        m=(lo+hi)/2
        if len(fn(m))>N: lo=m
        else: hi=m
    return fn(hi),hi
c,cr=fit(carrot,.8,3)
# --- creature: surface samples -> voxels with the baked colour
sc=trimesh.load(R+'assets/models/creature.glb'); g=list(sc.geometry.values())[0]
p,fi=trimesh.sample.sample_surface(g,400000,seed=1)
im=np.asarray(g.visual.material.baseColorTexture.convert('RGB')); b=trimesh.triangles.points_to_barycentric(g.triangles[fi],p)
uv=(g.visual.uv[g.faces[fi]]*b[:,:,None]).sum(1); H,W=im.shape[:2]
col=im[np.clip(((1-uv[:,1])%1*H).astype(int),0,H-1),np.clip((uv[:,0]%1*W).astype(int),0,W-1)]
def crea(r):
    k=np.round(p/r).astype(int); u,inv=np.unique(k,axis=0,return_inverse=True); inv=inv.ravel()
    n=np.bincount(inv); cc=np.stack([np.bincount(inv,col[:,j])/n for j in range(3)],1)
    return np.c_[u*r,cc]
k,kr=fit(crea,.015,.09)
# --- the song: 100 slices of time x 90 bands, from the real file
sr,w=wavfile.read(R+'assets/audio/fuffens_endless.wav'); w=w.astype(float)
if w.ndim>1:w=w.mean(1)
d=json.load(open(R+'assets/audio/fuffens_beatmap.json')); bpm=d['bpm']
w=w[int(sr*2):int(sr*(2+60/bpm*32))]; T,F=100,90
fs=np.geomspace(45,9000,F+1); hop=len(w)//T; S=np.zeros((T,F))
for i in range(T):
    seg=w[i*hop:i*hop+hop]; seg=np.pad(seg,(0,1<<16))[:1<<16] if len(seg)<1<<16 else seg[:1<<16]
    A=np.abs(np.fft.rfft(seg*np.hanning(len(seg)))); f=np.fft.rfftfreq(len(seg),1/sr)
    for j in range(F):
        q=(f>=fs[j])&(f<fs[j+1]); S[i,j]=A[q].max() if q.any() else 0
S=20*np.log10(S+1); S*=1; S-=np.percentile(S,35,axis=None); S=np.clip(S/np.percentile(S,99.5),0,1)**1.6
def fill(a,order):
    a=a[order(a)]; 
    if len(a)<N: a=np.concatenate([a,a[rng.integers(0,len(a),N-len(a))]]); 
    return a[:N]
nc,nk=len(c),len(k)
def pad(a): 
    ex=a[rng.integers(0,len(a),N-len(a))]; return np.concatenate([a,ex]),np.concatenate([np.ones(len(a)),np.zeros(len(ex))])
c,cs=pad(c); k,ks=pad(k)
# pair the shapes top to bottom with some noise, so blocks travel in readable flows
oc=np.argsort(c[:,1]+rng.normal(0,6,N)); ok=np.argsort(k[:,1]+rng.normal(0,.12,N))
c,cs=c[oc],cs[oc]; k,ks=k[ok],ks[ok]
si=np.arange(N); rng.shuffle(si); 
c[:,:3]/=52; k[:,:3]=k[:,:3]
q=lambda a,s:np.clip(np.round(a*s),-32767,32767).astype('<i2')
buf=q(c[:,:3],20000).tobytes()+q(k[:,:3],20000).tobytes()+si.astype('<u2').tobytes()
buf+=np.round(S.ravel()*255).astype('u1')[si].tobytes()+np.round(k[:,3:6]).astype('u1').tobytes()+cs.astype('u1').tobytes()+ks.astype('u1').tobytes()+c[:,3].astype('u1').tobytes()
open('out/a/blocks.bin','wb').write(buf)
print(nc,cr/52,nk,kr,len(buf),bpm,g.bounds.tolist(), S.mean())
