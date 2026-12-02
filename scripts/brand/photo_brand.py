"""
Builds the Cheskys OBSIDIAN BLUE brand images from the official artwork
(scripts/brand/source/cheskys-obsidian-blue.jpg) at higher quality, with the flag of
Kurdistan corrected to the official design.

  pip install spandrel opencv-python-headless scipy pillow   (spandrel brings PyTorch)
  python3 scripts/brand/photo_brand.py            (npm run brand:photo)

Steps:
  1. Upscale the artwork 4x with Real-ESRGAN (x4plus weights, downloaded once into the work folder).
  2. Correct both flags. The drawn suns' rays spilled out of the white stripe and did not have
     the official count: the waving flag gets the official sun (21 rays, #FFD700, inside the white
     stripe) under the cloth's own light, and the pedestal flag becomes the exact flag in perspective.
  3. Cut the brand family out of the corrected artwork: the logo (crowned knight before the flag,
     on an obsidian tile), the compact emblem (crowned C with the knight), the banner, the social
     header and the link-preview image.
  4. Export the web sizes into public/brand and record where each sun is
     (scripts/brand/photo-flags.json) for src/brand/brand.test.ts to check.
"""
import json, math, os, sys, urllib.request
import numpy as np, cv2
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'public', 'brand')
WORK = os.environ.get('BRAND_WORK', os.path.join(ROOT, 'node_modules', '.cache', 'brand-photo'))
SOURCE = os.path.join(HERE, 'source', 'cheskys-obsidian-blue.jpg')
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
def repaint_waving_sun(img, region, horse_line, sun_x, edge_top, edge_bot, remove_line=None, extra_horse=None, sun_scale=1.0, dbg=None, cloth_right=False, sun_at=None):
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
    if sun_at:
        # Around a hand-placed sun the white band is known: label by distance across the band
        scy, sst, srot = sun_at
        across=(yy-scy)*math.cos(srot)-(xs-sun_x)*math.sin(srot)
        local=np.where(across< -sst/2,0,np.where(across> sst/2,2,1))
        # The cloth waves, so trace its real edges column by column where they are visible
        # and interpolate across the columns the old rays cover.
        cls=np.full((H,W),-1,np.int8)
        cls[((h<20)|(h>330))&(s>.3)]=0; cls[(v>.42)&(s<.38)]=1; cls[(h>90)&(h<180)&(s>.22)]=2
        cls[old]=-1
        def trace(a_,b_):
            X=[];Y=[]
            x0_=max(int(sun_x-sst),0); x1_=min(int(sun_x+sst),W)
            for x in range(x0_,x1_):
                c=cls[max(int(scy-sst),0):min(int(scy+sst),H),x]
                idx=np.where((c[:-6]==a_)&(c[6:]==b_))[0]
                if len(idx): X.append(x); Y.append(int(idx[0])+3+max(int(scy-sst),0))
            if len(X)<8: return None
            X=np.array(X);Y=np.array(Y,float)
            k=7; Ys=np.array([np.median(Y[max(0,i-k):i+k+1]) for i in range(len(Y))])
            return np.interp(np.arange(W),X,Ys)
        top_c=trace(0,1); bot_c=trace(1,2)
        if top_c is not None and bot_c is not None:
            local=np.where(yy<top_c[None,:],0,np.where(yy>bot_c[None,:],2,1))
        stripe=np.where(old,local,stripe)
        # Sources: real cloth near the sun, by the same geometry and a loose colour check (folds included)
        loose=[((h<20)|(h>330))&(s>.3), (v>.42)&(s<.38), (h>90)&(h<180)&(s>.22)]
        near_sun=(np.abs(xs-sun_x)<sst*1.6)&(np.abs(yy-scy)<sst*1.6)
        for k in range(3):
            red_white_green=[red,white,green][k]
            [red,white,green][k][:]=red_white_green|(near_sun&(local==k)&loose[k]&~old)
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
    if sun_at:  # measured by hand where the cloth's folds mislead the edge fit: (centre y, stripe height, tilt)
        cy, st, rot_ = sun_at; slope = math.tan(rot_)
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
def obsidian_tile(art, size):
    """The artwork on a rounded obsidian tile with a machined chrome edge and an ice-blue hairline."""
    S = size * 2
    art = art.resize((S, S), Image.LANCZOS).convert('RGBA')
    r = int(S * 0.2)
    mask = Image.new('L', (S, S), 0); ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=r, fill=255)
    tile = Image.new('RGBA', (S, S), (0, 0, 0, 0)); tile.paste(art, (0, 0), mask)
    edge = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(edge)
    w = max(2, S // 110)
    d.rounded_rectangle([w // 2, w // 2, S - 1 - w // 2, S - 1 - w // 2], radius=r, outline=(221, 229, 240, 150), width=w)
    d.rounded_rectangle([w * 2, w * 2, S - 1 - w * 2, S - 1 - w * 2], radius=r - w * 2, outline=(114, 213, 255, 110), width=max(1, w // 2))
    tile.alpha_composite(edge)
    return tile.resize((size, size), Image.LANCZOS)

def main():
    os.makedirs(WORK, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    Image.open(SOURCE).convert('RGB').save(os.path.join(WORK, 'ob_src.png'))
    upscale(os.path.join(WORK, 'ob_src.png'), os.path.join(WORK, 'ob_x4.png'))
    art = Image.open(os.path.join(WORK, 'ob_x4.png')).convert('RGB')   # 6688 x 3764
    suns = {}

    # Flags. Coordinates were measured on the upscaled artwork.
    # Each correction runs on the area around its flag (with margin) and is pasted back.
    px, py = 2500, 2300
    part = place_flat_flag(art.crop((px, py, 3800, 3100)), [(2785 - px, 2535 - py), (3425 - px, 2535 - py), (3550 - px, 2895 - py), (2690 - px, 2895 - py)], shade_strength=.8)
    art.paste(part, (px, py))
    sx, sy0 = 1000, 100
    d = {}
    part = repaint_waving_sun(art.crop((sx, sy0, 2500, 1900)), (1250 - sx, 300 - sy0, 2300 - sx, 1700 - sy0),
                              [(2190 - sx, 0), (2190 - sx, 1800)], 1940 - sx, (420 - sy0, 900 - sy0), (1000 - sy0, 1420 - sy0), dbg=d,
                              remove_line=[(2300 - sx, 0), (2300 - sx, 1800)], sun_at=(925 - sy0, 520, 0.17))
    art.paste(part, (sx, sy0))
    sun = {'cx': d['cx'] + sx, 'cy': d['cy'] + sy0, 'stripe': d['stripe'], 'rot': d['rot']}
    W, H = art.size

    def record(name, box, size):
        f = size[0] / (box[2] - box[0])
        suns[name] = [{'cx': (sun['cx'] - box[0]) * f, 'cy': (sun['cy'] - box[1]) * f, 'stripe': sun['stripe'] * f, 'rot': sun['rot']}]

    def save(im, name, quality=88):
        path = os.path.join(OUT, name)
        if name.endswith('.webp'): im.save(path, quality=quality, method=6)
        elif name.endswith('.jpg'): im.convert('RGB').save(path, quality=quality, optimize=True, progressive=True)
        else: im.save(path, optimize=True)

    # Logo: the crowned knight before the flag, on an obsidian tile.
    lbox = (960, 140, 4120, 3300)
    logo_art = art.crop(lbox)
    for name, size, bg in [('logo-512.png', 512, None), ('logo-512.webp', 512, None), ('logo-256.webp', 256, None),
                           ('logo-128.webp', 128, None), ('icon-192.png', 192, None), ('apple-touch-icon.png', 180, '#05070D'),
                           ]:
        im = obsidian_tile(logo_art, size)
        if bg: base = Image.new('RGBA', im.size, bg); base.alpha_composite(im); im = base.convert('RGB')
        save(im, name, quality=90)
        record(name, lbox, (size, size))

    # Compact emblem: the crowned C with the knight, cut out of the black (light becomes opacity).
    e = np.asarray(art.crop((145, 3230, 525, 3610))).astype(np.float32) / 255
    alpha = np.clip((e.max(-1) - 0.07) / 0.33, 0, 1)
    rgb = np.clip(e / np.maximum(alpha[..., None], 1e-3), 0, 1)
    emb = Image.fromarray(np.dstack([rgb, alpha]).__mul__(255).astype(np.uint8), 'RGBA')
    for name, size in [('emblem-256.webp', 256), ('emblem-128.webp', 128), ('emblem-512.png', 512)]:
        save(emb.resize((size, size), Image.LANCZOS), name, quality=92)
    # Browser-tab icons: the emblem on a small obsidian tile, readable on light and dark tab bars
    for name, size in [('favicon-48.png', 48), ('favicon-32.png', 32), ('favicon-16.png', 16)]:
        S = size * 8
        tile = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        ImageDraw.Draw(tile).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=(5, 7, 13, 255), outline=(8, 124, 255, 255), width=max(2, S // 24))
        pad = int(S * 0.1); m = emb.resize((S - 2 * pad, S - 2 * pad), Image.LANCZOS)
        tile.alpha_composite(m, (pad, pad))
        save(tile.resize((size, size), Image.LANCZOS), name)

    # Banner (16:9, the whole artwork), social header (3:1), link preview (1200 x 630).
    for name, w in [('banner-2400.webp', 2400), ('banner-1200.webp', 1200)]:
        save(art.resize((w, round(w * H / W)), Image.LANCZOS), name); record(name, (0, 0, W, H), (w, 0))
    oh = round(W * 630 / 1200); oy = (H - oh) // 2 + 40
    save(art.crop((0, oy, W, oy + oh)).resize((1200, 630), Image.LANCZOS), 'og-1200x630.jpg'); record('og-1200x630.jpg', (0, oy, W, oy + oh), (1200, 630))
    sh = round(W / 3); sy = 100
    save(art.crop((0, sy, W, sy + sh)).resize((1500, 500), Image.LANCZOS), 'banner-1500x500.png'); record('banner-1500x500.png', (0, sy, W, sy + sh), (1500, 500))

    with open(os.path.join(HERE, 'photo-flags.json'), 'w') as f:
        json.dump({k: [{a: round(b, 3) for a, b in s.items()} for s in v] for k, v in suns.items()}, f, indent=2)
    print('sun', {k: round(v, 3) for k, v in sun.items()})
    print('wrote', ', '.join(sorted(suns)), 'favicons and emblems into public/brand')

if __name__ == '__main__':
    main()
