#!/usr/bin/env python3
"""Build a factual, U.S.-market vehicle dropdown from EPA certification records.
Refresh on demand from the EPA listing or use a local copy of the workbook.
The catalog is not an OEM parts-fitment database and omits ambiguous mixed ATV/UTV rows.
"""
import argparse,collections,csv,io,json,re,sys,urllib.request,urllib.parse,zipfile
from pathlib import Path
from html.parser import HTMLParser
from openpyxl import load_workbook

ROOT=Path(__file__).resolve().parents[1]
INDEX='https://www.epa.gov/compliance-and-fuel-economy-data/annual-certification-data-vehicles-engines-and-equipment'
NORM=lambda s: re.sub(r'[^a-z0-9]','',str(s).lower())
# Corporate entities -> familiar consumer-facing makes where unambiguous.
ALIASES={'suzukimotorcorporation':'Suzuki','americansuzukimotorcorporation':'Suzuki','americanhondamotorcoinc':'Honda','hondamotorcoltd':'Honda','yamahamotorcorporation':'Yamaha','yamahamotorcorporationusa':'Yamaha','kawasakimotorscorpus a':'Kawasaki','kawasakimotorscorpusa':'Kawasaki','ktmnorthamericainc':'KTM','polarisindustriesinc':'Polaris','polarissalesinc':'Polaris','arcticcat':'Arctic Cat','cfmotopowersportsinc':'CFMOTO','kymcousa':'KYMCO','kayo usainc':'Kayo','kayousainc':'Kayo','husqvarnamotorcyclesnorthamericainc':'Husqvarna','hisunmotorscorpus a':'Hisun','hisunmotorscorpusa':'Hisun','taomotorinc':'Tao Motor','taotaousainc':'Tao Motor'}

def make_name(s,year):
 s=' '.join(str(s or '').split()).strip(' ,;');key=NORM(s)
 if key=='bombardierrecreationalproductsinc':return 'Can-Am' if year>=2007 else 'Bombardier'
 return ALIASES.get(key,s)

def model_name(make,s):
 s=' '.join(str(s or '').split()).strip(' ,;');key=NORM(s)
 if make=='Suzuki':
  if key in {'quadracer450','ltr450','ltr450quadracer','quadracerltr450'}:return 'LT-R450'
  if key in {'quadsport400','quadsportz400','ltz400'}:return 'LT-Z400'
  if key in {'quadsport250','quadsportz250','ltz250'}:return 'LT-Z250'
  if key in {'quadracer250','lt250r'}:return 'LT250R'
  if key in {'quadracer500','lt500r','quadzilla'}:return 'LT500R'
 if make=='Yamaha':
  if key in {'banshee','banshee350','yfz350'}:return 'Banshee 350 (YFZ350)'
  if key in {'warrior','warrior350','yfm350x'}:return 'Warrior 350 (YFM350X)'
 return s

def add(out,type_,year,make,model):
 try:year=int(year)
 except (ValueError,TypeError):return
 if not 1960<=year<=2100 or type_ not in ('ATV','Dirt bike'):return
 make=make_name(make,year);model=model_name(make,model)
 if not 1<=len(make)<=50 or not 1<=len(model)<=80 or NORM(model) in ('','na','none','notapplicable','unknown','null','tbd','notavailable','various'):return
 if not NORM(make):return
 key=(type_,str(year),NORM(make),NORM(model));out.setdefault(key,(type_,str(year),make,model))

def add_models(out,t,y,m,models):
 if not isinstance(models,str):return
 for x in re.split(r'[,;\r\n]+',models):add(out,t,y,m,x)

def parse_modern(path):
 out={};w=load_workbook(path,read_only=True,data_only=True)
 try:
  sheet=w['Family Info'];rows=iter(sheet.values);header=None
  for row in rows:
   if 'Model Year' in row and 'Models Certified' in row:header={str(x).strip():i for i,x in enumerate(row) if x};break
  if header is None or not {'Model Year','Category','Manufacturer Name','Models Certified'}<=header.keys():raise ValueError('EPA spreadsheet schema changed')
  for row in rows:
   y,c,m,models=(row[header[k]] for k in ('Model Year','Category','Manufacturer Name','Models Certified'))
   if c in ('ATVA-Meet EPA & ARB ATV Definition','ATVB-Meeting EPA ATV Definition','All Terrain Vehicle'):t='ATV'
   elif c=='Off-Road Motorcycle':t='Dirt bike'
   else:continue # includes explicitly mixed ATV/UTV certification families; do not mislabel UTVs.
   add_models(out,t,y,m,models)
 finally:w.close()
 if len(out)<500:raise ValueError(f'Unexpectedly small EPA catalog ({len(out)}); refusing to replace current catalog')
 return out

def parse_legacy(archive):
 out={}
 with zipfile.ZipFile(archive) as z:
  for name in z.namelist():
   if name.endswith('/06m.txt'):
    for row in csv.reader(io.StringIO(z.read(name).decode('latin1')),delimiter='\t'):
     # The 2006 archive lacks a per-row category; accept only explicit ATV family suffix.
     if len(row)>12 and row[0].startswith('6') and row[0].endswith('ATV'):add_models(out,'ATV',2006,row[1],row[12])
   elif name.endswith('/07m.txt'):
    for row in csv.DictReader(io.StringIO(z.read(name).decode('latin1')),delimiter='\t'):
     if row.get('Vehicle Category')=='OFMC':add_models(out,'Dirt bike',2007,row.get('Manufacturer'),row.get('Models Covered by Certificate'))
 # Earlier archive files contain highway motorcycle certification; don't turn those into dirt bikes.
 return out

def parse_supplement(path):
 out={}
 for item in json.loads(path.read_text()):
  for year in range(item['first'],item['last']+1):add(out,item['type'],year,item['make'],item['model'])
 return out

def from_catalog(path):
 if not path.exists():return {}
 old=json.loads(path.read_text());out={}
 for t,years in old.get('types',{}).items():
  for y,makes in years.items():
   for make,models in makes.items():
    for model in models:add(out,t,y,make,model)
 return out

class Links(HTMLParser):
 def __init__(self):super().__init__();self.urls=[]
 def handle_starttag(self,tag,attrs):
  if tag!='a':return
  href=dict(attrs).get('href','');path=urllib.parse.urlparse(href).path.lower()
  if 'off-road-mc-atv-utv-recveh-' in path and path.endswith('.xlsx'):self.urls.append(urllib.parse.urljoin(INDEX,href))

def fetch(url,max_bytes):
 u=urllib.parse.urlparse(url)
 if u.scheme!='https' or u.hostname not in ('www.epa.gov','epa.gov'):raise ValueError('Unexpected EPA source URL')
 req=urllib.request.Request(url,headers={'User-Agent':'725Designs-VehicleCatalog/1.0 (public EPA data refresh)'})
 with urllib.request.urlopen(req,timeout=90) as response:
  final=urllib.parse.urlparse(response.geturl())
  if final.scheme!='https' or final.hostname not in ('www.epa.gov','epa.gov'):raise ValueError('Unexpected EPA redirect')
  data=response.read(max_bytes+1)
  if len(data)>max_bytes:raise ValueError('EPA download too large')
  return data

def download_workbook():
 parser=Links();parser.feed(fetch(INDEX,5_000_000).decode('utf-8','replace'))
 if len(set(parser.urls))!=1:raise ValueError('EPA workbook link not uniquely located; keep prior catalog')
 data=fetch(parser.urls[0],25_000_000)
 if not data.startswith(b'PK'):raise ValueError('EPA download is not an XLSX file')
 return io.BytesIO(data)

def write(out,path):
 types={}
 for t,y,make,model in sorted(out.values(),key=lambda v:(v[0],v[1],v[2].casefold(),v[3].casefold())):types.setdefault(t,{}).setdefault(y,{}).setdefault(make,[]).append(model)
 doc={'version':1,'source':'EPA off-road certification + sourced legacy/competition supplements; coverage is not complete','source_url':INDEX,'types':types}
 path.parent.mkdir(parents=True,exist_ok=True);tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(doc,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8');tmp.replace(path)
 print(f'{len(out):,} unique year/make/model/type combinations; '+', '.join(f'{t} {min(y)}–{max(y)}' for t,y in types.items()))

def main():
 p=argparse.ArgumentParser();p.add_argument('--workbook',type=Path);p.add_argument('--archive',type=Path);p.add_argument('--out',type=Path,default=ROOT/'public/vehicle-catalog.json');args=p.parse_args()
 # Prior history is retained; supplement preferred for canonical names, newer certs populate new years.
 records=parse_supplement(ROOT/'catalog/supplemental-models.json');records.update({k:v for k,v in from_catalog(args.out).items() if k not in records})
 if args.archive:
  for k,v in parse_legacy(args.archive).items():records.setdefault(k,v)
 for k,v in parse_modern(args.workbook or download_workbook()).items():records.setdefault(k,v)
 write(records,args.out)
if __name__=='__main__':main()
