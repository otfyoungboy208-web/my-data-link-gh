import {createFileRoute} from '@tanstack/react-router';
import {AdminOverview} from '@/components/admin-overview';
import {adminOverviewOptions} from '@/lib/admin-queries';
import {PageError,PageNotFound} from '@/components/page-state';
import {pageMeta} from '@/lib/seo';
export const Route=createFileRoute('/_authenticated/admin/analytics')({loader:({context})=>context.queryClient.ensureQueryData(adminOverviewOptions),head:()=>({meta:pageMeta('Admin Analytics | My Data Link GH','Manage marketplace records securely.')}),errorComponent:PageError,notFoundComponent:PageNotFound,component:()=> <AdminOverview analytics={true}/>});
