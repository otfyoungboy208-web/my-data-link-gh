import type {Database} from '@/integrations/supabase/types';
import {paystack} from './paystack.server';
import {isFinalOrder,isConfirmedRefund} from './payment-rules';
import {dataMart,object,type ProviderObject} from './datamart.server';
import {providerNetwork,providerCapacity,mapProviderStatus,canCancelProviderOrder} from './datamart-rules';
type OrderRow=Database['public']['Tables']['orders']['Row'];
export async function refundOrderInternal(order: OrderRow, reason: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (order.status === "REFUNDED") return { refunded: true };
  if (order.payment_method === "wallet") {
    const { error } = await supabaseAdmin.rpc("refund_wallet_order", { p_order_id: order.id, p_reason: reason });
    if (error) throw new Error(error.message);
    return { refunded: true };
  }
  const {data:payment,error:paymentError}=await supabaseAdmin.from('payments').select('reference,status,refund_id,refund_status').eq('order_id',order.id).eq('status','success').maybeSingle();
  if(paymentError)throw new Error(paymentError.message);
  if(!payment)throw new Error('A verified payment is required for refund.');
  if(!payment.refund_id){const {data:claimed,error:ce}=await supabaseAdmin.rpc('claim_paystack_refund',{p_reference:payment.reference});if(ce)throw new Error(ce.message);if(!claimed)return {refunded:true,pending:true};}
  try {
    const refund=payment.refund_id?await paystack(`refund/${encodeURIComponent(payment.refund_id)}`):await paystack('refund',{method:'POST',body:{transaction:payment.reference}});
    const refundStatus=String(refund['status']??'pending');
    const refundId=String(refund['id']??payment.refund_id??'');
    await supabaseAdmin.from('payments').update({refund_id:refundId,refund_status:refundStatus,gateway_response:refund}).eq('reference',payment.reference);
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
 const result=await dataMart(`order-status/${encodeURIComponent(order.provider_reference)}`);
 return applyProviderResult(order,result);
}
export async function fulfilOrder(orderId:string){
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {data:order,error}=await supabaseAdmin.from('orders').select('*').eq('id',orderId).single();if(error)throw new Error(error.message);
 if(isFinalOrder(order.status))return {status:order.status};if(order.payment_status!=='success')throw new Error('Payment must be verified before delivery.');
 if(order.provider_reference)return refreshProviderOrder(orderId);
 if(!process.env['DATAMART_API_KEY'])return {status:order.status,configured:false};
 const [{data:network,error:ne},{data:bundle,error:be}]=await Promise.all([supabaseAdmin.from('networks').select('slug').eq('id',order.network_id).single(),supabaseAdmin.from('bundles').select('capacity_mb').eq('id',order.bundle_id).single()]);if(ne||be||!network||!bundle)throw new Error('Bundle mapping unavailable.');
 const {data:claimed,error:ce}=await supabaseAdmin.rpc('claim_order_delivery',{p_order_id:orderId});if(ce)throw new Error(ce.message);if(!claimed)return {status:order.status,providerStatus:order.provider_status??'submission_pending'};
 const prefix=process.env['DATAMART_REFERENCE_PREFIX']??'MDL-';
 const requestPayload={phoneNumber:order.recipient_phone,network:providerNetwork(network.slug),capacity:providerCapacity(bundle.capacity_mb),gateway:'wallet',ref:`${prefix}${order.id}`};
 const idempotencyKey=`datamart-${order.id}`;
 const {error:te}=await supabaseAdmin.from('provider_transactions').upsert({order_id:order.id,provider_name:'Data provider',idempotency_key:idempotencyKey,request_payload:requestPayload,status:'processing'},{onConflict:'idempotency_key'});if(te)throw new Error(te.message);
 try{
 const response=await dataMart('purchase',{method:'POST',body:requestPayload,idempotencyKey});
 const d=object(response['data']);const reference=String(d['orderReference']??'');
 if(!reference){await supabaseAdmin.from('orders').update({provider_response:response,provider_status:'awaiting_reference'}).eq('id',orderId);return {status:'PROCESSING' as const};}
 await supabaseAdmin.from('orders').update({provider_reference:reference,provider_response:response,provider_status:String(d['orderStatus']??'processing')}).eq('id',orderId);
 // Re-read the provider's order, rather than treating request acceptance as delivery.
 return refreshProviderOrder(orderId);
 }catch(error){const message=error instanceof Error?error.message:'Data provider unavailable';await supabaseAdmin.from('provider_transactions').update({response_payload:{message},status:'processing'}).eq('order_id',orderId);await supabaseAdmin.from('orders').update({provider_status:'confirmation_required',failure_reason:'Provider confirmation is pending. No duplicate delivery has been submitted.'}).eq('id',orderId);return {status:'PROCESSING' as const,confirmationRequired:true};}
}
export async function processProviderUpdate(reference:string){
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data:order,error}=await supabaseAdmin.from('orders').select('id').eq('provider_reference',reference).maybeSingle();if(error)throw new Error(error.message);if(!order)return {received:false};await refreshProviderOrder(order.id);return {received:true};
}
export async function cancelProviderOrder(orderId:string,reason:string){const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data:order,error}=await supabaseAdmin.from('orders').select('*').eq('id',orderId).single();if(error)throw new Error(error.message);if(isFinalOrder(order.status)||order.payment_status!=='success'||!order.provider_reference)throw new Error('This order cannot be cancelled.');const current=await dataMart(`order-status/${encodeURIComponent(order.provider_reference)}`);const status=String(object(current['data'])['orderStatus']??'');if(!canCancelProviderOrder(status))throw new Error('Delivery has started; the provider does not allow cancellation.');await dataMart('cancel-order',{method:'POST',body:{reference:order.provider_reference,reason}});return refreshProviderOrder(orderId);}
export async function fulfilBulkOrders(ids:string[],batchKey:string){const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const requests:Array<{phoneNumber:string;network:string;capacity:string;ref:string}>=[];const rows:OrderRow[]=[];for(const id of ids){const {data:order,error}=await supabaseAdmin.from('orders').select('*').eq('id',id).single();if(error)throw new Error(error.message);if(order.payment_status!=='success'||order.provider_reference||isFinalOrder(order.status))throw new Error('Bulk delivery requires verified, unsubmitted orders only.');const {data:network}=await supabaseAdmin.from('networks').select('slug').eq('id',order.network_id).single();const {data:bundle}=await supabaseAdmin.from('bundles').select('capacity_mb').eq('id',order.bundle_id).single();if(!network||!bundle)throw new Error('Mapping unavailable');rows.push(order);requests.push({phoneNumber:order.recipient_phone,network:providerNetwork(network.slug),capacity:providerCapacity(bundle.capacity_mb),ref:`${process.env['DATAMART_REFERENCE_PREFIX']??'MDL-'}${order.id}`});}
const {data:claimed,error:claimError}=await supabaseAdmin.rpc('claim_bulk_delivery',{p_ids:ids,p_batch_key:batchKey});if(claimError)throw new Error(claimError.message);if(!claimed)throw new Error('One or more orders are already submitted. No batch was sent.');
const response=await dataMart('bulk-purchase',{method:'POST',body:{orders:requests},idempotencyKey:batchKey});const results=object(response['data'])['results'];if(Array.isArray(results))for(const value of results){const r=object(value);const ref=String(r['ref']??'');const order=rows.find(o=>ref.endsWith(o.id));if(!order)continue;const providerReference=String(r['orderReference']??'');if(providerReference){await supabaseAdmin.from('orders').update({provider_reference:providerReference,provider_response:r}).eq('id',order.id);await refreshProviderOrder(order.id);}}
return {submitted:rows.length};}

export async function refreshPaystackRefund(reference:string){const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const {data:payment,error}=await supabaseAdmin.from('payments').select('order_id,refund_id').eq('reference',reference).maybeSingle();if(error)throw new Error(error.message);if(!payment?.order_id||!payment.refund_id)return;const {data:order,error:oe}=await supabaseAdmin.from('orders').select('*').eq('id',payment.order_id).single();if(oe)throw new Error(oe.message);await refundOrderInternal(order,order.failure_reason??'Order refund');}
