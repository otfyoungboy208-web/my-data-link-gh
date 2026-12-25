import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const getCustomerOverview = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const [profile,wallet,metrics,orders,transactions,roles] = await Promise.all([
    context.supabase.from('profiles').select('*').eq('id',context.userId).single(),
    context.supabase.from('wallets').select('*').eq('user_id',context.userId).single(),
    context.supabase.rpc('get_customer_metrics'),
    context.supabase.from('orders').select('*').eq('user_id',context.userId).order('created_at',{ascending:false}).order('id').limit(5),
    context.supabase.from('wallet_transactions').select('*').eq('user_id',context.userId).order('created_at',{ascending:false}).order('id').limit(5),
    context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'}),
  ]);
  for(const result of [profile,wallet,metrics,orders,transactions,roles]) if(result.error) throw new Error(result.error.message);
  return {profile:profile.data!,wallet:wallet.data!,metrics:metrics.data,orders:orders.data!,transactions:transactions.data!,isAdmin:roles.data===true};
});
export const getCustomerRecords = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({kind:z.enum(['orders','payments','wallet_transactions','notifications','support_tickets']),q:z.string().max(120).default(''),status:z.string().max(40).default(''),page:z.number().int().min(1).max(100000).default(1)}).parse(d)).handler(async ({data,context}) => {
  const start=(data.page-1)*20; const q=data.q.replace(/[%_(),]/g,'');
  if(data.kind==='orders') {let query=context.supabase.from('orders').select('*',{count:'exact'}).eq('user_id',context.userId); if(q)query=query.ilike('reference',`%${q}%`); if(['PENDING','PROCESSING','COMPLETED','FAILED','REFUNDED'].includes(data.status)) query=query.eq('status',data.status as 'PENDING'|'PROCESSING'|'COMPLETED'|'FAILED'|'REFUNDED'); const r=await query.order('created_at',{ascending:false}).order('id').range(start,start+19);if(r.error)throw new Error(r.error.message);return {rows:r.data,count:r.count??0};}
  if(data.kind==='payments') {let query=context.supabase.from('payments').select('id,reference,amount_pesewas,currency,purpose,status,verified_at,created_at,refund_status',{count:'exact'}).eq('user_id',context.userId);if(q)query=query.ilike('reference',`%${q}%`);const r=await query.order('created_at',{ascending:false}).order('id').range(start,start+19);if(r.error)throw new Error(r.error.message);return {rows:r.data,count:r.count??0};}
  if(data.kind==='wallet_transactions') {const r=await context.supabase.from('wallet_transactions').select('*',{count:'exact'}).eq('user_id',context.userId).order('created_at',{ascending:false}).order('id').range(start,start+19);if(r.error)throw new Error(r.error.message);return {rows:r.data,count:r.count??0};}
  if(data.kind==='notifications') {const r=await context.supabase.from('notifications').select('*',{count:'exact'}).eq('user_id',context.userId).order('created_at',{ascending:false}).order('id').range(start,start+19);if(r.error)throw new Error(r.error.message);return {rows:r.data,count:r.count??0};}
  const r=await context.supabase.from('support_tickets').select('*',{count:'exact'}).eq('user_id',context.userId).order('created_at',{ascending:false}).order('id').range(start,start+19);if(r.error)throw new Error(r.error.message);return {rows:r.data,count:r.count??0};
});
export const saveProfile = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({fullName:z.string().trim().min(2).max(120),phone:z.string().regex(/^0\d{9}$/),orderUpdates:z.boolean(),marketing:z.boolean()}).parse(d)).handler(async ({data,context}) => {const {error}=await context.supabase.from('profiles').update({full_name:data.fullName,phone:data.phone,preferences:{orderUpdates:data.orderUpdates,marketing:data.marketing}}).eq('id',context.userId);if(error)throw new Error(error.code==='23505'?'This phone is already registered.':error.message);return {ok:true};});
export const markNotification = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({id:z.string().uuid()}).parse(d)).handler(async ({data,context}) => {const {error}=await context.supabase.from('notifications').update({read_at:new Date().toISOString()}).eq('id',data.id).eq('user_id',context.userId);if(error)throw new Error(error.message);return {ok:true};});
export const getCustomerOrder = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((d)=>z.object({id:z.string().uuid()}).parse(d)).handler(async ({data,context})=>{const {data:order,error}=await context.supabase.from('orders').select('*').eq('id',data.id).eq('user_id',context.userId).maybeSingle();if(error)throw new Error(error.message);return order;});
// Read-only figures for the customer dashboard, taken from the signed-in customer's own orders.
export const getCustomerDashboardStats = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const { summariseOrders } = await import('./dashboard-stats');
  const rows: Array<{amount_pesewas:number;bundle_size:string;status:string;payment_status:string;created_at:string}> = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const {data,error} = await context.supabase.from('orders').select('amount_pesewas,bundle_size,status,payment_status,created_at').eq('user_id',context.userId).order('created_at',{ascending:false}).order('id').range(offset,offset+999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return summariseOrders(rows, new Date());
});
