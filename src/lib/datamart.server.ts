import type {Json} from '@/integrations/supabase/types';
export const DATAMART_BASE_URL='https://api.datamartgh.shop/api/developer';
/**
 * status: HTTP status (0 when no answer arrived). readable: the provider sent an answer we could parse.
 * A timeout, dropped connection or unparseable body is never "readable".
 */
export class DataMartError extends Error{constructor(readonly status:number,readonly code:string,message:string,readonly readable:boolean=true){super(message);}}
export type ProviderObject=Record<string,Json|undefined>;
export function object(value:Json|undefined):ProviderObject{return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
export function dataMartConfigured(){return Boolean(process.env['DATAMART_API_KEY']);}
/** True when trying the same read again shortly is reasonable (no answer, rate limited or a server-side error). */
export function isTemporaryProviderError(error:unknown){return error instanceof DataMartError&&(!error.readable||error.status===429||error.status>=500);}
type DataMartOptions={method?:'GET'|'POST';body?:Json;idempotencyKey?:string;
  /** How long to wait for an answer. Reads default to 10s, writes to 30s. */
  timeoutMs?:number;
  /** Extra attempts after a temporary failure. Only for read-only calls — never set this on a purchase. */
  retries?:number};
async function dataMartOnce(path:string,options:DataMartOptions){
  const key=process.env['DATAMART_API_KEY'];if(!key)throw new Error('Data provider credentials are not configured.');
  const headers:Record<string,string>={'X-API-Key':key,'Content-Type':'application/json','Accept':'application/json','User-Agent':'MyDataLinkGH/1.0'};
  const second=process.env['DATAMART_API_SECRET'];if(second)headers['X-API-Secret']=second;
  if(options.idempotencyKey)headers['X-Idempotency-Key']=options.idempotencyKey;
  const method=options.method??'GET';
  let response:Response;let raw:string;
  try{
    response=await fetch(`${DATAMART_BASE_URL}/${path}`,{method,headers,...(options.body?{body:JSON.stringify(options.body)}:{}),signal:AbortSignal.timeout(options.timeoutMs??(method==='GET'?10000:30000))});
    raw=await response.text();
  }catch(error){
    const timedOut=error instanceof Error&&(error.name==='TimeoutError'||error.name==='AbortError');
    console.error('Data provider did not answer',path,timedOut?'timeout':'network');
    throw new DataMartError(0,timedOut?'TIMEOUT':'NETWORK',timedOut?'The data provider took too long to answer.':'The data provider could not be reached.',false);
  }
  let payload:ProviderObject;
  try{payload=JSON.parse(raw) as ProviderObject;}catch{throw new DataMartError(response.status,'INVALID_RESPONSE','The data provider returned an unreadable response.',false);}
  if(!response.ok||payload['status']!=='success'){
    const message=typeof payload['message']==='string'?payload['message']:'The provider request was not accepted.';
    const code=typeof payload['code']==='string'?payload['code']:'';
    console.error('Data provider request failed',path,response.status,code,message);
    throw new DataMartError(response.status,code,`${message} (${response.status}${code?`, ${code}`:''})`);
  }
  return payload;
}
export async function dataMart(path:string,options:DataMartOptions={}){
  const attempts=1+Math.max(0,options.retries??0);
  let lastError:unknown;
  for(let attempt=0;attempt<attempts;attempt++){
    try{return await dataMartOnce(path,options);}catch(error){
      lastError=error;
      if(attempt+1>=attempts||!isTemporaryProviderError(error))break;
      await new Promise(resolve=>setTimeout(resolve,400*(attempt+1)));
    }
  }
  throw lastError;
}
export async function requireCommerceReady(){const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data,error}=await supabaseAdmin.from('commerce_configuration').select('enabled').eq('id',true).single();if(error||!data.enabled||!dataMartConfigured())throw new Error('Data purchases and wallet funding are paused until delivery is activated. No payment has been taken.');}
