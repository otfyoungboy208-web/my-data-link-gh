import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { CustomerRecords } from '@/components/customer-records';
import { recordsOptions } from '@/lib/customer-queries';
import { PageError,PageNotFound } from '@/components/page-state';
import { pageMeta } from '@/lib/seo';
export const Route=createFileRoute('/_authenticated/notifications')({validateSearch:z.object({q:z.string().default('').catch(''),status:z.string().default('').catch(''),page:z.number().default(1).catch(1)}),loaderDeps:({search})=>search,loader:({context,deps})=>context.queryClient.ensureQueryData(recordsOptions('notifications',deps.q,deps.status,Math.max(1,deps.page))),head:()=>({meta:pageMeta('Notifications | My Data Link GH','View your private notifications and account activity.')}),errorComponent:PageError,notFoundComponent:PageNotFound,component:Page});
function Page(){const search=Route.useSearch();const navigate=Route.useNavigate();return <CustomerRecords kind="notifications" title="Notifications" search={search} onSearch={patch=>navigate({search:prev=>({...prev,...patch}),replace:true})}/>;}
