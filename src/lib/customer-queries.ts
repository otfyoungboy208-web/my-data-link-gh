import { queryOptions } from '@tanstack/react-query';
import { getCustomerOverview, getCustomerRecords,getCustomerOrder } from './customer.functions';
import { getTicket } from './support.functions';
export const overviewOptions = queryOptions({queryKey:['customer','overview'],queryFn:()=>getCustomerOverview(),staleTime:30000});
export function recordsOptions(kind:'orders'|'payments'|'wallet_transactions'|'notifications'|'support_tickets',q='',status='',page=1){return queryOptions({queryKey:['customer',kind,q,status,page],queryFn:()=>getCustomerRecords({data:{kind,q,status,page}})});}
export function orderOptions(id:string){return queryOptions({queryKey:['customer','order',id],queryFn:()=>getCustomerOrder({data:{id}})});}
export function ticketOptions(id:string){return queryOptions({queryKey:['customer','ticket',id],queryFn:()=>getTicket({data:{id}})});}
