# Turns the icons picked from scripts/logos/fetch.ts into the app's logo tiles (src/assets/logos, 144 px webp).
# Usage: python3 scripts/logos/tiles.py <folder with the fetched icons>   (needs Pillow; get the icons from the
# "Logos" workflow with scripts/lab-fetch.ts; vec-hdfc.png / vec-axis.png are the Simple Icons vectors, 192 px)
from PIL import Image, ImageDraw
import glob, os, sys
S=144; SRC=sys.argv[1]; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../src/assets/logos')
os.makedirs(OUT,exist_ok=True)
def L(n):
    for ext in ('webp','png'):
        hit=glob.glob(f'{SRC}/**/{n}.{ext}',recursive=True)
        if hit: return Image.open(hit[0]).convert('RGBA')
    raise SystemExit('missing '+n)
def full(im,bg=(255,255,255,255)):
    c=Image.new('RGBA',im.size,bg); c.alpha_composite(im); return c.resize((S,S),Image.LANCZOS)
def corner(im):  # rounded icon: paint its see-through corners in the colour next to them
    w,h=im.size; c=Image.new('RGBA',im.size,(255,255,255,255)); d=ImageDraw.Draw(c)
    for cx,cy,sx,sy in ((0,0,1,1),(w-1,0,-1,1),(0,h-1,1,-1),(w-1,h-1,-1,-1)):
        for k in range(0,w//2):
            px=im.getpixel((cx+sx*k,cy+sy*k))
            if px[3]>250: px=im.getpixel((min(max(cx+sx*(k+3),0),w-1),min(max(cy+sy*(k+3),0),h-1))); break
        d.rectangle([min(cx,cx+sx*w//2),min(cy,cy+sy*h//2),max(cx,cx+sx*w//2),max(cy,cy+sy*h//2)],fill=px[:3]+(255,))
    c.alpha_composite(im); return c.resize((S,S),Image.LANCZOS)
def white(im,scale,bg=(255,255,255,255)):
    im=im.crop(im.getchannel('A').point(lambda a:255 if a>12 else 0).getbbox()); r=scale*S/max(im.size)
    im=im.resize((round(im.width*r),round(im.height*r)),Image.LANCZOS); c=Image.new('RGBA',(S,S),bg); c.alpha_composite(im,((S-im.width)//2,(S-im.height)//2)); return c
def edge(im):  # round icon: fill the tile with the circle's own colour
    w,h=im.size; return full(im,im.getpixel((w//2,6))[:3]+(255,))
def kotak():
    im=L('banks-kotak-s1'); m=Image.new('L',(im.width*4,)*2,0); k=im.width*4/310
    ImageDraw.Draw(m).ellipse([(155-134)*k,(174-115.5)*k,(155+134)*k,(174+115.5)*k],fill=255); im.putalpha(m.resize(im.size,Image.LANCZOS)); return white(im,.84)
T={
 'amazon':corner(L('shops-amazon-play')),'flipkart':full(L('shops-flipkart-play')),'nykaa':full(L('shops-nykaa-play')),'myntra':full(L('shops-myntra-play')),'meesho':full(L('shops-meesho-play')),
 'ajio':white(L('shops-ajio-play'),.84),'tatacliq':full(L('shops-tatacliq-0')),'reliance':full(L('shops-reliance-s0')),'croma':full(L('shops-croma-0')),'poorvika':full(L('shops-poorvika-0')),
 'decathlon':full(L('shops-decathlon-s0')),'pharmeasy':full(L('shops-pharmeasy-0')),'netmeds':white(L('shops-netmeds-play'),.8),'boat':white(L('shops-boat-l0'),.82),'noise':full(L('shops-noise-s0')),
 'dermaco':corner(L('shops-dermaco-l1')),'mamaearth':white(L('shops-mamaearth-l1'),.62),'vijaysales':corner(L('shops-vijaysales-s1')),'jiomart':edge(L('shops-jiomart-play')),'purplle':full(L('shops-purplle-play')),
 'smytten':edge(L('shops-smytten-s0')),'blinkit':full(L('shops-blinkit-play')),'zepto':full(L('shops-zepto-play')),'instamart':full(L('shops-instamart-play')),'swiggy':full(L('shops-swiggy-play')),
 'bigbasket':corner(L('shops-bigbasket-1')),'dmart':full(L('shops-dmart-play')),
 'hdfc':white(L('vec-hdfc'),.62),'icici':full(L('banks-icici-play')),'sbi':full(L('banks-sbi-0')),'axis':white(L('vec-axis'),.62),'kotak':kotak(),'idfc':corner(L('banks-idfc-play')),
 'indusind':full(L('banks-indusind-1')),'bob':full(L('banks-bob-0')),'yes':corner(L('banks-yes-s0')),'au':edge(L('banks-au-play')),'rbl':corner(L('banks-rbl-play')),'hsbc':white(L('banks-hsbc-0'),.8),'sc':white(L('banks-sc-0'),.74),
 'federal':full(L('banks-federal-play')),'amex':full(L('banks-amex-play')),'onecard':full(L('banks-onecard-s0')),'canara':full(L('banks-canara-play')),'pnb':full(L('banks-pnb-0')),'union':corner(L('banks-union-play')),'dbs':corner(L('banks-dbs-play')),
 'gpay':full(L('pay-gpay-play')),'phonepe':full(L('pay-phonepe-play')),'paytm':full(L('pay-paytm-play')),'cred':full(L('pay-cred-play')),'supermoney':corner(L('pay-supermoney-play')),'bhim':full(L('pay-bhim-play')),
 'mobikwik':corner(L('pay-mobikwik-play')),'navi':full(L('pay-navi-play')),'jupiter':corner(L('pay-jupiter-0')),'pop':full(L('pay-pop-s0')),'slice':full(L('pay-slice-play')),'freecharge':corner(L('pay-freecharge-play')),
 'airtel':full(L('pay-airtel-play')),'whatsapp':full(L('pay-whatsapp-play')),'kiwi':corner(L('pay-kiwi-s0')),'lazypay':corner(L('pay-lazypay-s0')),'rupay':white(L('pay-rupay-0'),.7),'tataneu':full(L('pay-neupass-0')),
}
tot=0
for k,im in T.items():
    im.convert('RGB').save(f'{OUT}/{k}.webp',quality=90,method=6); tot+=os.path.getsize(f'{OUT}/{k}.webp')
print(len(T),'logos',tot//1024,'KB')
