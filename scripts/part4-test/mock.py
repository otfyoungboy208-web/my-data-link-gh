# Private API stand-in. All accounts and data below are test fixtures, not live customers.
import base64,hashlib,hmac,json,time,uuid,re,urllib.request,urllib.error
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from urllib.parse import urlparse,parse_qs
from threading import Lock
DB={};LOCK=Lock();USERS={'admin@test.local':('11111111-1111-4111-8111-111111111111','Admin Test'),'customer@test.local':('22222222-2222-4222-8222-222222222222','Customer Test'),'other@test.local':('33333333-3333-4333-8333-333333333333','Other Test')}
def now():return time.strftime('%Y-%m-%dT%H:%M:%S',time.gmtime())+'.000Z'
def b64(s):return base64.urlsafe_b64encode(s).decode().rstrip('=')
def user(i):
 e,n=next(((e,n) for e,(uid,n) in USERS.items() if uid==i),('',''))
 return {'id':i,'email':e,'aud':'authenticated','role':'authenticated','created_at':now(),'email_confirmed_at':now(),'user_metadata':{'full_name':n},'app_metadata':{'provider':'email','providers':['email']},'factors':[],'identities':[]}
def session(i):
 parts=b64(b'{"alg":"HS256","typ":"JWT"}')+'.'+b64(json.dumps({'sub':i,'role':'authenticated','aal':'aal1','email':user(i)['email'],'exp':int(time.time())+3600,'iat':int(time.time()),'iss':'http://localhost:54400/auth/v1','aud':'authenticated'}).encode());tok=parts+'.'+b64(hmac.new(b'test-only-fixture-key',parts.encode(),hashlib.sha256).digest())
 return {'access_token':tok,'refresh_token':i,'expires_in':3600,'expires_at':int(time.time())+3600,'token_type':'bearer','user':user(i)}
def seed():
 DB.clear();DB['profiles']=[{'id':i,'email':e,'full_name':n,'account_status':'active','preferences':{}} for e,(i,n) in USERS.items()];DB['user_roles']=[{'id':str(uuid.uuid4()),'user_id':i,'role':'admin' if e.startswith('admin') else 'user'} for e,(i,n) in USERS.items()];DB['wallets']=[{'id':str(uuid.uuid4()),'user_id':i,'balance_pesewas':12550,'currency':'GHS'} for i,n in USERS.values()];DB['orders']=[];DB['networks']=[];DB['bundles']=[];DB['website_settings']=[];DB['commerce_configuration']=[{'enabled':True}]
seed()
class H(BaseHTTPRequestHandler):
 def log_message(self,*x):pass
 def do_GET(self):self.run()
 def do_POST(self):self.run()
 def do_PATCH(self):self.run()
 def do_DELETE(self):self.run()
 def do_OPTIONS(self):self.respond({})
 def respond(self,d,status=200,headers={}):
  b=json.dumps(d).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(b)));self.send_header('Access-Control-Allow-Origin',self.headers.get('Origin','*'));self.send_header('Access-Control-Allow-Headers','*');self.send_header('Access-Control-Allow-Methods','GET,POST,PATCH,DELETE,OPTIONS');
  for k,v in headers.items():self.send_header(k,v)
  self.end_headers();self.wfile.write(b)
 def run(self):
  try:
   path=urlparse(self.path).path;qs=parse_qs(urlparse(self.path).query);raw=self.rfile.read(int(self.headers.get('Content-Length','0')));d=json.loads(raw) if raw and 'application/json' in self.headers.get('Content-Type','') else {}
   if self.command=='OPTIONS':return self.respond({})
   if path=='/test/reset':
    with LOCK:seed()
    return self.respond({'ok':True})
   if path=='/test/db':return self.respond(DB)
   if path=='/test/token':return self.respond(session(USERS[d['email']][0]))
   if path=='/auth/v1/token':
    if qs.get('grant_type',[''])[0]=='refresh_token':return self.respond(session(d['refresh_token']))
    if d.get('email') not in USERS or d.get('password')!='correct-password':return self.respond({'msg':'Invalid login credentials'},400)
    return self.respond(session(USERS[d['email']][0]))
   if path=='/auth/v1/user':
    try:i=json.loads(base64.urlsafe_b64decode(self.headers.get('Authorization','').split('.')[1]+'==='))['sub']
    except:return self.respond({'msg':'Unauthorized'},401)
    return self.respond(user(i))
   if path=='/auth/v1/logout':return self.respond({})
   if path.startswith('/auth/v1/passkeys'):
    req=urllib.request.Request('http://localhost:54500'+path.removeprefix('/auth/v1'),data=raw if self.command in ('POST','PATCH') else None,method=self.command,headers={'Content-Type':'application/json','Authorization':self.headers.get('Authorization','')})
    try:
     with urllib.request.urlopen(req) as r:return self.respond(json.load(r),r.status)
    except urllib.error.HTTPError as e:return self.respond(json.load(e),e.code)
    except:return self.respond({'msg':'Native passkeys unavailable on test service'},404)
   if path=='/auth/v1/.well-known/jwks.json':return self.respond({'keys':[]})
   if path.startswith('/storage/v1/'):
    if path=='/storage/v1/bucket':return self.respond({'name':'advertisements'})
    if path.startswith('/storage/v1/object/sign/') and self.command=='POST':return self.respond([{'path':p,'signedURL':'/object/sign/advertisements/'+p+'?token=test'} for p in d.get('paths',[])])
    if self.command=='GET':
     self.send_response(200);self.send_header('Content-Type','image/png');self.end_headers();self.wfile.write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8ioAAAAASUVORK5CYII='));return
    if self.command=='POST':DB.setdefault('_images',{})[path]=len(raw);return self.respond({'Key':path.replace('/storage/v1/object/',''),'Id':uuid.uuid4().hex})
    return self.respond([])
   if path.startswith('/rest/v1/rpc/'):
    rpc=path.rsplit('/',1)[1]
    if rpc=='has_role':return self.respond(any(x['user_id']==d['_user_id'] and x['role']==d['_role'] for x in DB['user_roles']))
    if rpc=='get_admin_analytics':return self.respond({'customers':2,'orders':0,'revenue':0,'openTickets':0})
    if rpc=='get_customer_metrics':return self.respond({'ordersToday':0,'dataPurchasedMb':0,'totalSpentPesewas':0})
    if rpc=='record_advertisement_event':
     ad=next((x for x in DB.get('advertisements',[]) if x['id']==d['p_advertisement_id']),None)
     if not ad or not ad['is_active'] or (ad.get('starts_at') and ad['starts_at']>now()) or(ad.get('ends_at') and ad['ends_at']<=now()):return self.respond(False)
     stats=DB.setdefault('advertisement_stats',[]);row=next((x for x in stats if x['advertisement_id']==ad['id']),None)
     if not row:row={'advertisement_id':ad['id'],'impressions':0,'clicks':0};stats.append(row)
     row['impressions' if d['p_kind']=='impression' else 'clicks']+=1;return self.respond(True)
    return self.respond({})
   if not path.startswith('/rest/v1/'):return self.respond({'msg':'not implemented'},404)
   table=path.rsplit('/',1)[1]
   with LOCK:
    rows=DB.setdefault(table,[])
    def match(r):
     for k,vals in qs.items():
      if k in ('select','order','limit','offset','on_conflict'):continue
      op,_,val=vals[0].partition('.');a=r.get(k)
      if val=='true':val=True
      if val=='false':val=False
      if op=='eq' and str(a)!=str(val):return False
      if op=='neq' and str(a)==str(val):return False
      if op=='in' and str(a) not in str(val).strip('()').split(','):return False
      if op=='gt' and (a is None or str(a)<=str(val)):return False
      if op=='lt' and (a is None or str(a)>=str(val)):return False
     return True
    found=[r for r in rows if match(r)]
    if self.command=='POST':
     found=[]
     for item in (d if isinstance(d,list) else [d]):
      key=qs.get('on_conflict',['key' if table=='website_settings' else 'id'])[0];old=next((r for r in rows if r.get(key)==item.get(key)),None) if 'resolution=merge-duplicates' in self.headers.get('Prefer','') else None
      if old:old.update(item);found.append(old);continue
      item={'id':str(uuid.uuid4()),'created_at':now(),'updated_at':now(),**item}
      if table=='support_tickets':item={'status':'open','priority':'normal','channel':'ticket','customer_last_read_at':None,'admin_last_read_at':None,'last_message_at':None,**item}
      if table=='advertisements':item={'sort_order':0,**item}
      rows.append(item);found.append(item)
    if self.command=='PATCH':
     for r in found:r.update(d)
    if self.command=='DELETE':DB[table]=[r for r in rows if r not in found]
    for part in reversed(qs.get('order',[''])[0].split(',')):
     if part:parts=part.split('.');found.sort(key=lambda r:str(r.get(parts[0]) or ''),reverse='desc' in parts)
    total=len(found);found=found[int(qs.get('offset',['0'])[0]):][:int(qs.get('limit',['10000'])[0])]
    cols=qs.get('select',['*'])[0]
    if cols!='*':found=[{k:r.get(k) for k in cols.split(',')} for r in found]
    found=json.loads(json.dumps(found))
   single='application/vnd.pgrst.object+json' in self.headers.get('Accept','')
   if single and len(found)!=1:return self.respond({'code':'PGRST116','msg':'No row'},406)
   return self.respond(found[0] if single else found,201 if self.command=='POST' else 200,{'Content-Range':f'0-{max(0,len(found)-1)}/{total}'})
  except Exception as e:print(str(e),flush=True);self.respond({'msg':str(e)},500)
ThreadingHTTPServer.request_queue_size=256
ThreadingHTTPServer(('127.0.0.1',54400),H).serve_forever()
