# Rebuilds the falcon web files from the source photos. Run from the repo root: python3 design/falcon/grade.py
# The soaring tile (public/brand/falcon/falcon-soaring-*.webp) uses the soaring crop with a darker grade:
# lo=(8,12,18), hi=(178,186,196), contrast=1.3, gamma=1.3.
import sys
from PIL import Image, ImageOps, ImageFilter
import numpy as np
SRC='design/falcon/source/'; OUT='public/brand/falcon/'
def mono(im, lo=(5,8,13), hi=(236,241,246), gamma=1.0, contrast=1.0):
    g=np.asarray(ImageOps.grayscale(im)).astype(np.float32)/255.0
    g=np.clip((g-0.5)*contrast+0.5,0,1)**gamma
    # gentle S-curve
    g=g*g*(3-2*g)*0.35+g*0.65
    lo=np.array(lo,np.float32); hi=np.array(hi,np.float32)
    rgb=lo+(hi-lo)*g[...,None]
    return Image.fromarray(rgb.clip(0,255).astype(np.uint8),'RGB')
def save(im,name,widths,q=72):
    for w in widths:
        h=round(im.height*w/im.width); r=im.resize((w,h),Image.LANCZOS)
        r.save(f'{OUT}{name}-{w}.webp','WEBP',quality=q,method=6)
        print(name,w,h)
# 1. Hero: peregrine on black, square crop on head and chest
im=Image.open(SRC+'DSFBTBqjGxk.jpg'); W,H=im.size
side=int(W*0.92); x0=int(W*0.04); y0=int(H*0.27)
hero=mono(im.crop((x0,y0,x0+side,y0+side)),contrast=1.08,gamma=1.05)
save(hero,'falcon-portrait',[480,800,1200],q=70)
# 2. Tournaments tile: soaring peregrine, 4:3 crop on the bird
im=Image.open(SRC+'xLBIXuH-4a4.jpg'); W,H=im.size
cw=W; ch=int(cw*3/4); cy=int(H*0.47)-ch//2
tile=mono(im.crop((0,cy,cw,cy+ch)),lo=(10,16,24),hi=(226,232,240),contrast=1.25,gamma=1.25)
save(tile,'falcon-soaring',[400,800],q=70)
# 3. Silhouette: wings spread, alpha from distance to sky blue
im=Image.open(SRC+'SYqu-ixuY0M.jpg').convert('RGB'); a=np.asarray(im).astype(np.float32)
sky=np.median(a[:40].reshape(-1,3),axis=0)
d=np.sqrt(((a-sky)**2).sum(-1)); alpha=np.clip((d-38)/40,0,1)
mask=Image.fromarray((alpha*255).astype(np.uint8),'L').filter(ImageFilter.GaussianBlur(0.8))
bbox=mask.point(lambda v:255 if v>40 else 0).getbbox(); print('bbox',bbox)
pad=30; bbox=(bbox[0]-pad,bbox[1]-pad,bbox[2]+pad,bbox[3]+pad)
m=mask.crop(bbox)
sil=Image.new('RGBA',m.size,(255,255,255,0)); sil.putalpha(m)
for w in (240,640):
    h=round(sil.height*w/sil.width); sil.resize((w,h),Image.LANCZOS).save(f'{OUT}falcon-wings-{w}.webp','WEBP',quality=80,method=6); print('wings',w,h)
# 4. Feather texture
im=Image.open(SRC+'GemvpwvCy34.jpg')
fe=mono(im,contrast=1.1)
save(fe,'feather-texture',[960],q=55)
