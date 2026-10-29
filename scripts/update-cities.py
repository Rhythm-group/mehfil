import urllib.request,zipfile,io,json,unicodedata,pathlib
base='https://download.geonames.org/export/dump/'
req=lambda u:urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=40).read()
admin={r[0]:r[1] for line in req(base+'admin1CodesASCII.txt').decode().splitlines() if len(r:=line.split('\t'))>=2}
rows=zipfile.ZipFile(io.BytesIO(req(base+'cities15000.zip'))).read('cities15000.txt').decode().splitlines()
normalize=lambda s:''.join(c for c in unicodedata.normalize('NFKD',s) if not unicodedata.combining(c))
cities=[]
for line in rows:
 r=line.split('\t')
 if r[8]!='IN':continue
 name=normalize(r[1]);state=normalize(admin.get('IN.'+r[10],r[10]));cities.append({'id':r[0],'name':name,'state':state,'latitude':round(float(r[4]),5),'longitude':round(float(r[5]),5),'population':int(r[14]),'aliases':','.join(normalize(x) for x in r[3].split(',') if x.isascii())[:350]})
cities.sort(key=lambda x:-x['population'])
pathlib.Path('lib/indian-cities.json').write_text(json.dumps(cities,ensure_ascii=False,separators=(',',':')))
print(len(cities),'Indian populated places bundled')
