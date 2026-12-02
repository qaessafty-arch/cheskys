"""
Builds the Cheskys logo, banner, share image and icons from the concept artwork
(scripts/brand/source/cheskys-concept.jpeg) at higher quality, with the flag of
Kurdistan corrected to the official design.

  pip install spandrel opencv-python-headless scipy pillow   (spandrel brings PyTorch)
  python3 scripts/brand/photo_brand.py

Steps:
  1. Cut the logo tile and the banner out of the concept image.
  2. Upscale both 4x with Real-ESRGAN (x4plus weights, downloaded once into the work folder).
  3. Correct every flag: the drawn suns had the wrong number of rays and spilled out of the
     white stripe. Each is replaced by the official sun (21 rays, inside the white stripe,
     #FFD700) and the pedestal flags by the exact flag in perspective. The cloth keeps its
     original light and folds; the rays that stuck out are refilled from the stripe around them.
  4. Replace the banner's garbled floor reflection with a mirror image of the pedestal flag.
  5. Export the web sizes into public/brand and record where each sun is
     (scripts/brand/photo-flags.json) for src/brand/brand.test.ts to check.
"""
import json, math, os, sys, urllib.request
import numpy as np, cv2
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'public', 'brand')
WORK = os.environ.get('BRAND_WORK', os.path.join(ROOT, 'node_modules', '.cache', 'brand-photo'))
SOURCE = os.path.join(HERE, 'source', 'cheskys-concept.jpeg')
WEIGHTS_URL = 'https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth'

# Must match src/brand/kurdistanFlag.ts
RED=(0xED,0x1C,0x24); WHITE=(255,255,255); GREEN=(0x00,0xA6,0x51); SUN=(0xFF,0xD7,0x00)
def hsv(a):
    a=a.astype(np.float32)/255; r,g,b=a[...,0],a[...,1],a[...,2]
    mx=a.max(-1); mn=a.min(-1); d=mx-mn+1e-6
    h=np.where(mx==r,((g-b)/d)%6,np.where(mx==g,(b-r)/d+2,(r-g)/d+4))*60
    s=np.where(mx>0,(mx-mn)/(mx+1e-6),0); return h,s,mx
def sun_polys(cx,cy,stripe,rot=0.0,sx=1.0,sy=1.0,shear=0.0):
    """Official sun (21 rays, tips at .47 stripe, disc .26 stripe) as polygons; optional affine."""
    outer=stripe*.47; disc=stripe*.26; step=2*math.pi/21
    def T(x,y):  # local -> image
        x,y=x*sx+shear*y, y*sy
        c,s=math.cos(rot),math.sin(rot); return (cx+x*c-y*s, cy+x*s+y*c)
    rays=[]
    for i in range(21):
        a=-math.pi/2+i*step
        rays.append([T(math.cos(a-step/2)*disc*.98,math.sin(a-step/2)*disc*.98),T(math.cos(a)*outer,math.sin(a)*outer),T(math.cos(a+step/2)*disc*.98,math.sin(a+step/2)*disc*.98)])
    circ=[T(math.cos(t)*disc,math.sin(t)*disc) for t in np.linspace(0,2*math.pi,120,endpoint=False)]
    return rays,circ
def sun_mask(size,polys,ss=4):
    W,H=size; m=Image.new('L',(W*ss,H*ss),0); d=ImageDraw.Draw(m)
    rays,circ=polys
    for p in rays+[circ]: d.polygon([(x*ss,y*ss) for x,y in p],fill=255)
    return m.resize((W,H),Image.LANCZOS)
def flat_flag(w,h,ss=4):
    """Exact flag image w x h (2:3 expected)."""
    W,H=w*ss,h*ss; im=Image.new('RGB',(W,H)); d=ImageDraw.Draw(im); st=H/3
    d.rectangle([0,0,W,st],fill=RED); d.rectangle([0,st,W,2*st],fill=WHITE); d.rectangle([0,2*st,W,H],fill=GREEN)
    rays,circ=sun_polys(W/2,H/2,st)
    for p in rays+[circ]: d.polygon(p,fill=SUN)
    return im.resize((w,h),Image.LANCZOS)
def masked_blur(arr, mask, k):
    """Blur of arr using only masked pixels; holes are filled from ever wider neighbourhoods."""
    m=mask.astype(np.float32); out=None; wsum=None
    for kk in (k,k*3,k*9,k*27):
        num=cv2.GaussianBlur(arr*m,(0,0),kk); den=cv2.GaussianBlur(m,(0,0),kk)
        est=num/np.maximum(den,1e-6); w=np.clip(den*4,0,1)
        if out is None: out=est*w; wsum=w
        else: rest=np.clip(1-wsum,0,1); out=out+est*w*rest; wsum=wsum+w*rest
    return out/np.maximum(wsum,1e-6)
def place_flat_flag(img, quad, feather=1.5, shade_strength=1.0):
    """Replace a planar flag with the exact flag in perspective, keeping the original light."""
    a=np.asarray(img).astype(np.float32)/255; H,W,_=a.shape
    fw,fh=1500,1000; flag=np.asarray(flat_flag(fw,fh)).astype(np.float32)/255
    M=cv2.getPerspectiveTransform(np.float32([[0,0],[fw,0],[fw,fh],[0,fh]]),np.float32(quad))
    warped=cv2.warpPerspective(flag,M,(W,H),flags=cv2.INTER_AREA)
    cov=cv2.warpPerspective(np.ones((fh,fw),np.float32),M,(W,H),flags=cv2.INTER_LINEAR)
    # Light: original luminance relative to the brightest part of each stripe, without the old sun.
    h,s,v=hsv((a*255).astype(np.uint8)); sunold=cv2.dilate(((h>20)&(h<65)&(s>.3)).astype(np.uint8),np.ones((9,9),np.uint8))>0
    L=a.mean(-1)
    stripe=cv2.warpPerspective(np.repeat(np.array([0,1,2],np.float32),fh//3+1)[:fh,None].repeat(fw,1),M,(W,H),flags=cv2.INTER_NEAREST)
    shade=np.ones((H,W),np.float32)
    inside=cov>0.99
    for k in range(3):
        sel=inside&(np.abs(stripe-k)<.5)&~sunold
        if sel.sum()<50: continue
        ref=np.percentile(L[sel],92); f=masked_blur(L/ref,sel,6)
        shade=np.where(np.abs(stripe-k)<.5,f,shade)
    shade=np.clip(1+(shade-1)*shade_strength,.35,1.0)
    out=warped*shade[...,None]
    alpha=cv2.GaussianBlur(cov,(0,0),feather)[...,None]
    res=a*(1-alpha)+out*alpha
    return Image.fromarray((np.clip(res,0,1)*255+.5).astype(np.uint8))
def left_of_polyline(shape, pts):
    """Boolean mask of pixels left of a top-to-bottom polyline (x interpolated per row)."""
    H,W=shape; pts=sorted(pts,key=lambda p:p[1]); ys=np.arange(H)
    xs=np.interp(ys,[p[1] for p in pts],[p[0] for p in pts],left=-1e9,right=-1e9)
    return np.arange(W)[None,:] < xs[:,None]
def repaint_waving_sun(img, region, horse_line, sun_x, edge_top, edge_bot, remove_line=None, extra_horse=None, sun_scale=1.0, dbg=None, cloth_right=False):
    """Remove the drawn sun from a waving flag and paint the official 21-ray sun inside the white stripe."""
    A=np.asarray(img).astype(np.float32)/255; H,W,_=A.shape
    x0,y0,x1,y1=region
    h,s,v=hsv((A*255).astype(np.uint8))
    yel=(h>18)&(h<68)&(s>.28)&(v>.3)
    red=((h<16)|(h>338))&(s>.42)&(v>.18); green=(h>95)&(h<178)&(s>.3)&(v>.1)
    white=(s<.2)&(v>.62)
    inreg=np.zeros((H,W),bool); inreg[y0:y1,x0:x1]=True
    cloth_side=left_of_polyline((H,W),horse_line)
    if cloth_right: cloth_side=~cloth_side
    if extra_horse is not None: cloth_side&=~extra_horse
    rem_side=((~left_of_polyline((H,W),remove_line)) if cloth_right else left_of_polyline((H,W),remove_line)) if remove_line else cloth_side
    old=cv2.dilate((yel&inreg&rem_side).astype(np.uint8),np.ones((11,11),np.uint8))>0
    old&=rem_side
    (pt,nt),(pb,nb)=fit_edges_lum(A,old,cloth_side,(x0,x1,3),edge_top,edge_bot)
    yy=np.arange(H)[:,None]; xs=np.arange(W)[None,:]
    top=np.polyval(pt,xs); bot=np.polyval(pb,xs)
    stripe=np.where(yy<top,0,np.where(yy<bot,1,2))
    # Removed pixels take the stripe of the nearest real cloth pixel, so the stripe edges keep their local shape.
    from scipy.ndimage import distance_transform_edt
    lab=np.full((H,W),-1,np.int8)
    for k,m in enumerate([red,white,green]): lab[m&inreg&cloth_side&~old&~yel]=k
    known=lab>=0
    _,(iy,ix)=distance_transform_edt(~known,return_indices=True)
    near=lab[iy,ix]
    stripe=np.where(old&(near>=0),near,stripe)
    # Cloth colour per stripe, from that stripe's own pixels (keeps folds and light), used to fill the old rays.
    fill=A.copy()
    for k,m in enumerate([red,white,green]):
        sel=m&inreg&cloth_side&~old&(stripe==k)&~cv2.dilate(yel.astype(np.uint8),np.ones((5,5),np.uint8)).astype(bool)
        est=np.stack([masked_blur(A[...,c],sel,5) for c in range(3)],-1)
        tgt=old&(stripe==k)
        fill[tgt]=est[tgt]
    # Official sun: centred on the white stripe at sun_x, sized from the stripe height there.
    t=np.polyval(pt,sun_x); b=np.polyval(pb,sun_x); cy=(t+b)/2; st=(b-t)*sun_scale
    slope=(np.polyval(pt,sun_x+20)+np.polyval(pb,sun_x+20)-t-b)/2/20
    polys=sun_polys(sun_x,cy,st,rot=float(np.arctan(slope)))
    sm=np.asarray(sun_mask((W,H),polys)).astype(np.float32)/255
    # Light on the sun follows the white cloth under it.
    wsel=white&inreg&cloth_side&~old&(stripe==1)
    L=fill.mean(-1); ref=np.percentile(L[wsel],95)
    shade=np.clip(masked_blur(L/ref,wsel,8),.45,1.0)
    sun=np.array(SUN,np.float32)/255*shade[...,None]
    paint=sm*cv2.GaussianBlur(cloth_side.astype(np.float32),(0,0),1.2)
    out=fill*(1-paint[...,None])+sun*paint[...,None]
    if dbg is not None: dbg.update(dict(top=pt,bot=pb,nt=nt,nb=nb,cx=float(sun_x),cy=float(cy),stripe=float(st),rot=float(np.arctan(slope))))
    return Image.fromarray((np.clip(out,0,1)*255+.5).astype(np.uint8))

def fit_edges_lum(A, old, cloth_side, xr, yr_top, yr_bot, deg=2):
    """Red->white and white->green edges per column from luminance crossings, fitted robustly."""
    L=cv2.GaussianBlur(A.mean(-1),(0,0),2)
    res=[]
    for (ya,yb,sign) in [(yr_top[0],yr_top[1],1),(yr_bot[0],yr_bot[1],-1)]:
        X=[];Y=[]
        for x in range(*xr):
            col=L[ya:yb,x]; bad=(old[ya:yb,x]|~cloth_side[ya:yb,x])
            d=np.diff(col)*sign
            d[bad[1:]|bad[:-1]]=0
            i=int(np.argmax(d))
            if d[i]<0.02: continue
            # sharpest luminance step = stripe edge (dark->light going down for the top edge, light->dark for the bottom)
            lo=col[max(i-15,0)]; hi=col[min(i+15,len(col)-1)]
            if abs(hi-lo)<0.25: continue
            X.append(x);Y.append(ya+i+.5)
        X=np.array(X,float);Y=np.array(Y,float)
        for _ in range(4):
            p=np.polyfit(X,Y,deg); r=np.abs(np.polyval(p,X)-Y); keep=r<max(5,np.percentile(r,75)); X,Y=X[keep],Y[keep]
        res.append((np.polyfit(X,Y,deg),len(X)))
    return res

def mirror_reflection(img, src_box, dst_top, region, strength=.42, blur=2.5, fade=.9):
    """Replace a reflection area with the mirrored source (the object above the floor), fading away."""
    A=np.asarray(img).astype(np.float32)/255; H,W,_=A.shape
    x0,y0,x1,y1=region
    hole=np.zeros((H,W),bool); hole[y0:y1,x0:x1]=True
    floor=np.stack([masked_blur(A[...,c],~hole,10) for c in range(3)],-1)
    out=A.copy(); out[hole]=floor[hole]
    sx0,sy0,sx1,sy1=src_box; src=A[sy0:sy1,sx0:sx1][::-1]
    src=cv2.GaussianBlur(src,(0,0),blur)
    h=src.shape[0]; ramp=np.clip(1-np.arange(h)/(h*fade),0,1)[:,None,None]*strength
    ty=dst_top; th=min(h,H-ty)
    seg=out[ty:ty+th,sx0:sx1]
    out[ty:ty+th,sx0:sx1]=seg*(1-ramp[:th])+np.maximum(seg,src[:th])*ramp[:th]
    # soft edge between the filled floor and its surroundings
    m=cv2.GaussianBlur(hole.astype(np.float32),(0,0),6)[...,None]
    res=A*(1-m)+out*m
    return Image.fromarray((np.clip(res,0,1)*255+.5).astype(np.uint8))

# ---------------------------------------------------------------- upscaling
def upscale(src_png, dst_png):
    if os.path.exists(dst_png): return
    import torch
    from spandrel import ModelLoader
    w = os.path.join(WORK, 'RealESRGAN_x4plus.pth')
    if not os.path.exists(w): urllib.request.urlretrieve(WEIGHTS_URL, w)
    torch.set_num_threads(os.cpu_count() or 4)
    m = ModelLoader().load_from_file(w).eval()
    img = np.asarray(Image.open(src_png).convert('RGB')).astype(np.float32) / 255
    H, W, _ = img.shape; S = m.scale; T = 256; P = 16
    out = np.zeros((H * S, W * S, 3), np.float32)
    with torch.no_grad():
        for y in range(0, H, T):
            for x in range(0, W, T):
                y0, x0 = max(y - P, 0), max(x - P, 0); y1, x1 = min(y + T + P, H), min(x + T + P, W)
                t = torch.from_numpy(img[y0:y1, x0:x1]).permute(2, 0, 1)[None]
                r = m(t)[0].permute(1, 2, 0).clamp(0, 1).numpy()
                yy, xx = (y - y0) * S, (x - x0) * S; h, w_ = min(T, H - y) * S, min(T, W - x) * S
                out[y * S:y * S + h, x * S:x * S + w_] = r[yy:yy + h, xx:xx + w_]
    Image.fromarray((out * 255 + .5).astype(np.uint8)).save(dst_png)

# ---------------------------------------------------------------- pipeline
def main():
    os.makedirs(WORK, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    src = Image.open(SOURCE).convert('RGB')
    src.crop((362, 24, 914, 576)).save(os.path.join(WORK, 'logo_src.png'))
    src.crop((10, 604, 1266, 1194)).save(os.path.join(WORK, 'banner_src.png'))
    upscale(os.path.join(WORK, 'logo_src.png'), os.path.join(WORK, 'logo_x4.png'))
    upscale(os.path.join(WORK, 'banner_src.png'), os.path.join(WORK, 'banner_x4.png'))
    suns = {}

    # Logo (2208 x 2208 after upscaling). Coordinates were measured on the upscaled image.
    logo = Image.open(os.path.join(WORK, 'logo_x4.png')).convert('RGB')
    logo = place_flat_flag(logo, [(940, 1772), (1312, 1772), (1360, 2012), (882, 2012)], shade_strength=.8)
    horse = [(826, 424), (774, 570), (714, 720), (660, 860), (610, 980), (570, 1070), (560, 1200)]
    d = {}
    logo = repaint_waving_sun(logo, (60, 300, 860, 1250), horse, 531, (380, 620), (820, 1120),
                              remove_line=[(x + 40, y) for x, y in horse], dbg=d)
    logo_sun = {k: d[k] for k in ('cx', 'cy', 'stripe', 'rot')}
    N = logo.width
    mask = Image.new('L', (N * 2, N * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle([44, 44, (N - 22) * 2, (N - 50) * 2], radius=940, fill=255)
    logo = logo.convert('RGBA'); logo.putalpha(mask.resize((N, N), Image.LANCZOS))

    def save_logo(name, size, bg=None):
        im = logo.resize((size, size), Image.LANCZOS)
        if bg: base = Image.new('RGBA', im.size, bg); base.alpha_composite(im); im = base.convert('RGB')
        if name.endswith('.webp'): im.save(os.path.join(OUT, name), quality=90, method=6)
        else: im.save(os.path.join(OUT, name), optimize=True)
        f = size / N
        suns[name] = [{'cx': logo_sun['cx'] * f, 'cy': logo_sun['cy'] * f, 'stripe': logo_sun['stripe'] * f, 'rot': logo_sun['rot']}]
    for name, size, bg in [('logo-512.png', 512, None), ('logo-512.webp', 512, None), ('logo-256.webp', 256, None),
                           ('logo-128.webp', 128, None), ('icon-192.png', 192, None),
                           ('apple-touch-icon.png', 180, '#07040F'), ('favicon-48.png', 48, None), ('favicon-32.png', 32, None)]:
        save_logo(name, size, bg)
    for small in ('favicon-48.png', 'favicon-32.png'): suns.pop(small)  # too small to count rays

    # Banner (5024 x 2360 after upscaling).
    ban = Image.open(os.path.join(WORK, 'banner_x4.png')).convert('RGB')
    ban = place_flat_flag(ban, [(1625, 1653), (1922, 1653), (1946, 1848), (1596, 1848)], shade_strength=.8)
    d = {}
    ban = repaint_waving_sun(ban, (2160, 400, 2720, 1150), [(2150, 300), (2150, 1200)], 2445, (500, 760), (850, 1100),
                             dbg=d, cloth_right=True)
    ban_sun = {k: d[k] for k in ('cx', 'cy', 'stripe', 'rot')}
    ban = mirror_reflection(ban, (1590, 1640, 1955, 1860), 2150, (1585, 2140, 1960, 2330))
    BW, BH = ban.size

    def save_crop(name, box, size, quality=88):
        im = ban.crop(box).resize(size, Image.LANCZOS)
        if name.endswith('.webp'): im.save(os.path.join(OUT, name), quality=quality, method=6)
        elif name.endswith('.jpg'): im.save(os.path.join(OUT, name), quality=quality, optimize=True, progressive=True)
        else: im.save(os.path.join(OUT, name), optimize=True)
        f = size[0] / (box[2] - box[0])
        suns[name] = [{'cx': (ban_sun['cx'] - box[0]) * f, 'cy': (ban_sun['cy'] - box[1]) * f, 'stripe': ban_sun['stripe'] * f, 'rot': ban_sun['rot']}]
    full = (0, 0, BW, BH)
    save_crop('banner-2400.webp', full, (2400, round(2400 * BH / BW)))
    save_crop('banner-1200.webp', full, (1200, round(1200 * BH / BW)))
    ow = round(BH * 1200 / 630); ox = BW - ow - 60  # keep the whole wordmark; trim the scenery on the left
    save_crop('og-1200x630.jpg', (ox, 0, ox + ow, BH), (1200, 630))
    sh = round(BW / 3); sy = 168  # whole pedestal flag in view; only the crown's tips are trimmed
    save_crop('banner-1500x500.png', (0, sy, BW, sy + sh), (1500, 500))

    with open(os.path.join(HERE, 'photo-flags.json'), 'w') as f:
        json.dump({k: [{a: round(b, 3) for a, b in s.items()} for s in v] for k, v in suns.items()}, f, indent=2)
    print('wrote', ', '.join(sorted(suns)), 'and favicon-32/48 into public/brand')

if __name__ == '__main__':
    main()
