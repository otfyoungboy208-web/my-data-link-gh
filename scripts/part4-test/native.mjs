// A test-only Auth passkey service: real WebAuthn verification, in-memory fixture accounts only.
import {createServer} from 'node:http';
import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {createHmac,randomUUID} from 'node:crypto';
const credentials=new Map(),challenges=new Map();
const now=()=>new Date().toISOString();
function userId(req){try{return JSON.parse(Buffer.from((req.headers.authorization??'').split('.')[1],'base64url')).sub;}catch{return null;}}
function session(uid){const user={id:uid,email:'admin@test.local',aud:'authenticated',role:'authenticated',created_at:now(),user_metadata:{full_name:'Admin Test'},app_metadata:{provider:'email',providers:['email']},factors:[]};const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');const parts=b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:uid,role:'authenticated',email:user.email,aal:'aal1',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000),iss:'http://localhost:54400/auth/v1',aud:'authenticated'});return {access_token:parts+'.'+createHmac('sha256','test-only-fixture-key').update(parts).digest('base64url'),refresh_token:uid,expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user};}
createServer(async(req,res)=>{let body='';for await(const c of req)body+=c;const d=body?JSON.parse(body):{};const path=req.url;const uid=userId(req);const send=(s,obj)=>{res.writeHead(s,{'Content-Type':'application/json'});res.end(JSON.stringify(obj));};try{
 if(path==='/passkeys'&&req.method==='GET')return send(200,[...credentials.values()].filter(c=>c.userId===uid).map(c=>({id:c.id,friendly_name:c.name,created_at:c.createdAt,last_used_at:c.lastUsedAt})));
 if(path.startsWith('/passkeys/')&&req.method==='DELETE'){const id=path.split('/').at(-1);const c=credentials.get(id);if(!c||c.userId!==uid)return send(403,{msg:'Not yours'});credentials.delete(id);return send(200,{});}
 if(path.startsWith('/passkeys/')&&req.method==='PATCH'){const c=credentials.get(path.split('/').at(-1));if(!c||c.userId!==uid)return send(403,{msg:'Not yours'});c.name=d.friendly_name;return send(200,c);}
 if(path==='/passkeys/registration/options'){
  if(!uid)return send(401,{msg:'Sign in'});
  const options=await generateRegistrationOptions({rpName:'My Data Link GH',rpID:'localhost',userName:'admin@test.local',userID:new TextEncoder().encode(uid),authenticatorSelection:{residentKey:'required',userVerification:'required'},attestationType:'none'});const id=randomUUID();challenges.set(id,{type:'register',userId:uid,challenge:options.challenge,origin:'http://localhost:8091'});return send(200,{challenge_id:id,options,expires_at:Math.floor(Date.now()/1000)+300});
 }
 if(path==='/passkeys/registration/verify'){
  const c=challenges.get(d.challenge_id);challenges.delete(d.challenge_id);if(!c||c.type!=='register'||c.userId!==uid)return send(400,{msg:'Expired or wrong owner'});
  const result=await verifyRegistrationResponse({response:d.credential,expectedChallenge:c.challenge,expectedOrigin:c.origin,expectedRPID:'localhost',requireUserVerification:true});if(!result.verified)return send(400,{msg:'Invalid credential'});const id=randomUUID();credentials.set(id,{id,userId:uid,credential:result.registrationInfo.credential,name:'Passkey',createdAt:now()});return send(200,{id,friendly_name:'Passkey',created_at:now()});
 }
 if(path==='/passkeys/authentication/options'){
  const options=await generateAuthenticationOptions({rpID:'localhost',userVerification:'required',allowCredentials:[]});const id=randomUUID();challenges.set(id,{type:'authenticate',challenge:options.challenge,origin:'http://localhost:8091'});return send(200,{challenge_id:id,options,expires_at:Math.floor(Date.now()/1000)+300});
 }
 if(path==='/passkeys/authentication/verify'){
  const challenge=challenges.get(d.challenge_id);challenges.delete(d.challenge_id);if(!challenge||challenge.type!=='authenticate')return send(400,{msg:'Expired request'});const c=[...credentials.values()].find(c=>c.credential.id===d.credential.id);if(!c)return send(400,{msg:'Unknown credential'});const result=await verifyAuthenticationResponse({response:d.credential,expectedChallenge:challenge.challenge,expectedOrigin:challenge.origin,expectedRPID:'localhost',credential:c.credential,requireUserVerification:true});if(!result.verified)return send(400,{msg:'Invalid credential'});c.credential.counter=result.authenticationInfo.newCounter;c.lastUsedAt=now();return send(200,session(c.userId));
 }
 send(404,{msg:'Not found'});
}catch(e){send(400,{msg:e.message});}}).listen(54500,'127.0.0.1');
