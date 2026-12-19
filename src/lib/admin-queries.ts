import {queryOptions} from '@tanstack/react-query';
import {getAdminOverview,getAdminRecords,getAdminCustomer} from './admin.functions';
export const adminOverviewOptions=queryOptions({queryKey:['admin','overview'],queryFn:()=>getAdminOverview()});
export type AdminResource='profiles'|'orders'|'payments'|'wallets'|'wallet_transactions'|'bundles'|'networks'|'support_tickets'|'contact_submissions'|'audit_logs'|'website_settings'|'user_roles'|'provider_transactions'|'provider_configs';
export function adminRecordsOptions(resource:AdminResource,q='',status='',page=1){return queryOptions({queryKey:['admin',resource,q,status,page],queryFn:()=>getAdminRecords({data:{resource,q,status,page}})});}
export function adminCustomerOptions(id:string){return queryOptions({queryKey:['admin','customer',id],queryFn:()=>getAdminCustomer({data:{id}})});}
