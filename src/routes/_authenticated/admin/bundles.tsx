import {createFileRoute} from '@tanstack/react-router';
import {z} from 'zod';
import {AdminRecords} from '@/components/admin-records';
import {adminRecordsOptions} from '@/lib/admin-queries';
import {PageError,PageNotFound} from '@/components/page-state';
import {pageMeta} from '@/lib/seo';
export const Route=createFileRoute('/_authenticated/admin/bundles')({validateSearch:z.object({q:z.string().default('').catch(''),status:z.string().default('').catch(''),page:z.number().default(1).catch(1)}),loaderDeps:({search})=>search,loader:({context,deps})=>context.queryClient.ensureQueryData(adminRecordsOptions('bundles',deps.q,deps.status,Math.max(1,deps.page))),head:()=>({meta:pageMeta('Admin Bundles | My Data Link GH','Manage marketplace bundles securely.')}),errorComponent:PageError,notFoundComponent:PageNotFound,component:Page});
function Page(){const search=Route.useSearch();const navigate=Route.useNavigate();return <AdminRecords resource="bundles" title="Bundles" search={search} onSearch={patch=>navigate({search:prev=>({...prev,...patch}),replace:true})}/>;}
