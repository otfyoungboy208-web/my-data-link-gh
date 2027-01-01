import type {Database} from '@/integrations/supabase/types';
import {paystack} from './paystack.server';
import {keepCharge} from './processing-fee';
import {isFinalOrder,isConfirmedRefund} from './payment-rules';
import {dataMart,object,DataMartError,type ProviderObject} from './datamart.server';
import {providerNetwork,providerCapacity,mapProviderStatus,canCancelProviderOrder,classifyProviderFailure,nextDeliveryStep} from './datamart-rules';
type OrderRow=Database['public']['Tables']['orders']['Row'];
export async function refundOrderInternal(order: OrderRow, reason: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (order.status === "REFUNDED") return { refunded: true };
  if (order.payment_method === "wallet") {
    const { error } = await supabaseAdmin.rpc("refund_wallet_order", { p_order_id: order.id, p_reason: reason });
    if (error) throw new Error(error.message);
    return { refunded: true };
  }
  const {data:payment,error:paymentError}=await supabaseAdmin.from('payments').select('reference,status,refund_id,refund_status,gateway_response').eq('order_id',order.id).eq('status','success').maybeSingle();
  if(paymentError)throw new Error(paymentError.message);
  if(!payment)throw new Error('A verified payment is required for refund.');
  if(!payment.refund_id){const {data:claimed,error:ce}=await supabaseAdmin.rpc('claim_paystack_refund',{p_reference:payment.reference});if(ce)throw new Error(ce.message);if(!claimed)return {refunded:true,pending:true};}
  try {
    const refund=payment.refund_id?await paystack(`refund/${encodeURIComponent(payment.refund_id)}`):await paystack('refund',{method:'POST',body:{transaction:payment.reference}});
    const refundStatus=String(refund['status']??'pending');
    const refundId=String(refund['id']??payment.refund_id??'');
    await supabaseAdmin.from('payments').update({refund_id:refundId,refund_status:refundStatus,gateway_response:keepCharge(refund,payment.gateway_response)}).eq('reference',payment.reference);
    if(isConfirmedRefund(refundStatus)){await supabaseAdmin.from('payments').update({status:'refunded'}).eq('reference',payment.reference);await supabaseAdmin.from('orders').update({status:'REFUNDED',payment_status:'refunded',failure_reason:reason}).eq('id',order.id);return {refunded:true};}
    await supabaseAdmin.from('orders').update({status:'FAILED',failure_reason:`Refund ${refundStatus}: ${reason}`}).eq('id',order.id);
    return {refunded:true,pending:true};
  } catch(error){console.error('Refund could not be confirmed',error);return {refunded:false};}
}


async function applyProviderResult(order:OrderRow,payload:ProviderObject){
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const d=object(payload['data']);
 const status=String(d['orderStatus']??d['status']??'processing').toLowerCase();
 const reference=typeof d['orderReference']==='string'?d['orderReference']:typeof d['reference']==='string'?d['reference']:order.provider_reference;
 const local=mapProviderStatus(status);
 if(isFinalOrder(order.status))return {status:order.status};
 const {data:changed,error}=await supabaseAdmin.from('orders').update({status:local,provider_status:status,provider_reference:reference,provider_response:payload,provider_checked_at:new Date().toISOString(),failure_reason:local==='FAILED'?`Data provider reported ${status}`:null}).eq('id',order.id).eq('payment_status','success').not('status','in','(COMPLETED,REFUNDED)').select('id').maybeSingle();
 if(error)throw new Error(error.message);
 await supabaseAdmin.from('provider_transactions').update({status:local==='COMPLETED'?'completed':local==='FAILED'?'failed':'processing',provider_reference:reference,response_payload:payload}).eq('order_id',order.id);
 if(changed&&local==='COMPLETED'&&order.user_id)await supabaseAdmin.from('notifications').insert({user_id:order.user_id,title:'Data delivered',message:`${order.bundle_name} delivery has been confirmed.`,kind:'order'});
 if(local==='FAILED')await refundOrderInternal(order,`Data provider reported ${status}`);
 return {status:local,providerStatus:status};
}
export async function refreshProviderOrder(orderId:string){
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:order,error}=await supabaseAdmin.from('orders').select('*').eq('id',orderId).single();if(error)throw new Error(error.message);
 if(isFinalOrder(order.status))return {status:order.status};if(order.payment_status!=='success')throw new Error('A verified payment is required.');
 if(!order.provider_reference)return {status:order.status,providerStatus:order.provider_status??'not_submitted'};
 const result=await dataMart(`order-status/${encodeURIComponent(order.provider_reference)}`,{retries:1});
 return applyProviderResult(order,result);
}
async function readAttempts(orderId:string){
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data}=await supabaseAdmin.from('provider_transactions').select('response_payload').eq('idempotency_key',`datamart-${orderId}`).maybeSingle();
 const attempts=Number(object(data?.response_payload)['attempts']??0);
 return Number.isFinite(attempts)&&attempts>0?attempts:0;
}
/**
 * Sends one delivery request. The caller must already hold the exclusive right to submit this order
 * (the atomic delivery claim, or the retry_safe → resubmitting switch), so two requests never race.
 * The same reference and idempotency key are sent on every attempt.
 */
async function submitToProvider(order:OrderRow){
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const orderId=order.id;
 const [{data:network,error:ne},{data:bundle,error:be}]=await Promise.all([supabaseAdmin.from('networks').select('slug').eq('id',order.network_id).single(),supabaseAdmin.from('bundles').select('capacity_mb').eq('id',order.bundle_id).single()]);
 const prefix=process.env['DATAMART_REFERENCE_PREFIX']??'MDL-';
 const idempotencyKey=`datamart-${orderId}`;
 const previousAttempts=await readAttempts(orderId);
 if(ne||be||!network||!bundle){
  // Nothing was sent, so sending later is safe once the catalogue mapping is readable again.
  await supabaseAdmin.from('orders').update({provider_status:'retry_safe',provider_checked_at:new Date().toISOString(),failure_reason:'Delivery is queued. No duplicate delivery has been submitted.'}).eq('id',orderId).is('provider_reference',null);
  return {status:'PROCESSING' as const,retryScheduled:true};
 }
 const requestPayload={phoneNumber:order.recipient_phone,network:providerNetwork(network.slug),capacity:providerCapacity(bundle.capacity_mb),gateway:'wallet',ref:`${prefix}${orderId}`};
 const {error:te}=await supabaseAdmin.from('provider_transactions').upsert({order_id:orderId,provider_name:'Data provider',idempotency_key:idempotencyKey,request_payload:requestPayload,response_payload:{attempts:previousAttempts},status:'processing'},{onConflict:'idempotency_key'});
 if(te){
  await supabaseAdmin.from('orders').update({provider_status:'retry_safe',provider_checked_at:new Date().toISOString(),failure_reason:'Delivery is queued. No duplicate delivery has been submitted.'}).eq('id',orderId).is('provider_reference',null);
  return {status:'PROCESSING' as const,retryScheduled:true};
 }
 const attempts=previousAttempts+1;
 try{
  const response=await dataMart('purchase',{method:'POST',body:requestPayload,idempotencyKey,timeoutMs:30000});
  const d=object(response['data']);const reference=String(d['orderReference']??'');
  if(!reference){
   // Accepted without a reference: the provider may be delivering. Never resend; a person must confirm.
   await supabaseAdmin.from('provider_transactions').update({response_payload:{attempts,outcome:'accepted_without_reference',response}}).eq('idempotency_key',idempotencyKey);
   await supabaseAdmin.from('orders').update({provider_response:response,provider_status:'awaiting_reference',provider_checked_at:new Date().toISOString()}).eq('id',orderId);
   return {status:'PROCESSING' as const,confirmationRequired:true};
  }
  await supabaseAdmin.from('orders').update({provider_reference:reference,provider_response:response,provider_status:String(d['orderStatus']??'processing'),provider_checked_at:new Date().toISOString(),failure_reason:null}).eq('id',orderId);
  await supabaseAdmin.from('provider_transactions').update({provider_reference:reference,response_payload:{attempts,outcome:'accepted',response}}).eq('idempotency_key',idempotencyKey);
  // Re-read the provider's order, rather than treating request acceptance as delivery.
  try{return await refreshProviderOrder(orderId);}catch(error){console.error('Delivery accepted; status check will be repeated',error);return {status:'PROCESSING' as const};}
 }catch(error){
  const message=error instanceof Error?error.message:'Data provider unavailable';
  const failure=classifyProviderFailure(error instanceof DataMartError?{httpStatus:error.status,readable:error.readable}:{});
  await supabaseAdmin.from('provider_transactions').update({response_payload:{attempts,outcome:failure,message},status:'processing'}).eq('idempotency_key',idempotencyKey);
  if(failure==='refused'){
   await supabaseAdmin.from('orders').update({provider_status:'retry_safe',provider_checked_at:new Date().toISOString(),failure_reason:'The data provider could not take this order yet. It will be retried automatically; no duplicate delivery has been submitted.'}).eq('id',orderId).is('provider_reference',null);
   return {status:'PROCESSING' as const,retryScheduled:true};
  }
  await supabaseAdmin.from('orders').update({provider_status:'confirmation_required',provider_checked_at:new Date().toISOString(),failure_reason:'Provider confirmation is pending. No duplicate delivery has been submitted.'}).eq('id',orderId).is('provider_reference',null);
  return {status:'PROCESSING' as const,confirmationRequired:true};
 }
}
/**
 * Moves one paid order forward by exactly one safe step: first submission, a status check, a retry that the
 * provider clearly refused earlier, a refund after repeated refusals, or flagging it for review.
 * Safe to call any number of times and from several places at once.
 */
export async function recoverOrder(orderId:string){
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:order,error}=await supabaseAdmin.from('orders').select('*').eq('id',orderId).single();if(error)throw new Error(error.message);
 if(isFinalOrder(order.status))return {status:order.status};
 if(order.payment_status!=='success')throw new Error('Payment must be verified before delivery.');
 if(!process.env['DATAMART_API_KEY'])return {status:order.status,configured:false};
 const attempts=order.provider_reference||!order.delivery_claimed_at?0:await readAttempts(orderId);
 const step=nextDeliveryStep(order,attempts);
 if(step==='check_status')return refreshProviderOrder(orderId);
 if(step==='submit'){
  const {data:claimed,error:ce}=await supabaseAdmin.rpc('claim_order_delivery',{p_order_id:orderId});if(ce)throw new Error(ce.message);
  if(!claimed)return {status:order.status,providerStatus:order.provider_status??'submission_pending'};
  return submitToProvider(order);
 }
 if(step==='resubmit'){
  // One statement moves retry_safe → resubmitting, so only one caller can win the right to resend.
  const {data:won,error:we}=await supabaseAdmin.from('orders').update({provider_status:'resubmitting',provider_checked_at:new Date().toISOString()}).eq('id',orderId).eq('provider_status','retry_safe').is('provider_reference',null).eq('payment_status','success').in('status',['PENDING','PROCESSING']).select('id').maybeSingle();
  if(we)throw new Error(we.message);
  if(!won)return {status:order.status,providerStatus:'submission_pending'};
  return submitToProvider(order);
 }
 if(step==='refund'){
  const result=await refundOrderInternal(order,'The data provider could not take this order after several attempts');
  return {status:order.status,refundStarted:result.refunded};
 }
 if(step==='needs_review'){
  if(order.provider_status!=='confirmation_required'&&order.provider_status!=='awaiting_reference')await supabaseAdmin.from('orders').update({provider_status:'confirmation_required',failure_reason:'Provider confirmation is pending. No duplicate delivery has been submitted.'}).eq('id',orderId).is('provider_reference',null);
  return {status:order.status,confirmationRequired:true};
 }
 return {status:order.status,providerStatus:order.provider_status??'submission_pending'};
}
export async function fulfilOrder(orderId:string){return recoverOrder(orderId);}
export async function processProviderUpdate(reference:string){
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data:order,error}=await supabaseAdmin.from('orders').select('id').eq('provider_reference',reference).maybeSingle();if(error)throw new Error(error.message);if(!order)return {received:false};await refreshProviderOrder(order.id);return {received:true};
}
export async function cancelProviderOrder(orderId:string,reason:string){const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data:order,error}=await supabaseAdmin.from('orders').select('*').eq('id',orderId).single();if(error)throw new Error(error.message);if(isFinalOrder(order.status)||order.payment_status!=='success'||!order.provider_reference)throw new Error('This order cannot be cancelled.');const current=await dataMart(`order-status/${encodeURIComponent(order.provider_reference)}`);const status=String(object(current['data'])['orderStatus']??'');if(!canCancelProviderOrder(status))throw new Error('Delivery has started; the provider does not allow cancellation.');await dataMart('cancel-order',{method:'POST',body:{reference:order.provider_reference,reason}});return refreshProviderOrder(orderId);}
export async function fulfilBulkOrders(ids:string[],batchKey:string){const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const requests:Array<{phoneNumber:string;network:string;capacity:string;ref:string}>=[];const rows:OrderRow[]=[];for(const id of ids){const {data:order,error}=await supabaseAdmin.from('orders').select('*').eq('id',id).single();if(error)throw new Error(error.message);if(order.payment_status!=='success'||order.provider_reference||isFinalOrder(order.status))throw new Error('Bulk delivery requires verified, unsubmitted orders only.');const {data:network}=await supabaseAdmin.from('networks').select('slug').eq('id',order.network_id).single();const {data:bundle}=await supabaseAdmin.from('bundles').select('capacity_mb').eq('id',order.bundle_id).single();if(!network||!bundle)throw new Error('Mapping unavailable');rows.push(order);requests.push({phoneNumber:order.recipient_phone,network:providerNetwork(network.slug),capacity:providerCapacity(bundle.capacity_mb),ref:`${process.env['DATAMART_REFERENCE_PREFIX']??'MDL-'}${order.id}`});}
const {data:claimed,error:claimError}=await supabaseAdmin.rpc('claim_bulk_delivery',{p_ids:ids,p_batch_key:batchKey});if(claimError)throw new Error(claimError.message);if(!claimed)throw new Error('One or more orders are already submitted. No batch was sent.');
const response=await dataMart('bulk-purchase',{method:'POST',body:{orders:requests},idempotencyKey:batchKey});const results=object(response['data'])['results'];if(Array.isArray(results))for(const value of results){const r=object(value);const ref=String(r['ref']??'');const order=rows.find(o=>ref.endsWith(o.id));if(!order)continue;const providerReference=String(r['orderReference']??'');if(providerReference){await supabaseAdmin.from('orders').update({provider_reference:providerReference,provider_response:r}).eq('id',order.id);await refreshProviderOrder(order.id);}}
return {submitted:rows.length};}

export async function refreshPaystackRefund(reference:string){const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data:payment,error}=await supabaseAdmin.from('payments').select('order_id,refund_id').eq('reference',reference).maybeSingle();if(error)throw new Error(error.message);if(!payment?.order_id||!payment.refund_id)return;const {data:order,error:oe}=await supabaseAdmin.from('orders').select('*').eq('id',payment.order_id).single();if(oe)throw new Error(oe.message);await refundOrderInternal(order,order.failure_reason??'Order refund');}
