import {createFileRoute,Outlet} from '@tanstack/react-router';
import {getAdminOverview} from '@/lib/admin.functions';
import {AdminVerification} from '@/components/admin-verification';
import {AdminLayout} from '@/components/admin-layout';
import {PageError,PageNotFound} from '@/components/page-state';
export const Route=createFileRoute('/_authenticated/admin')({beforeLoad:async()=>{await getAdminOverview();},errorComponent:PageError,notFoundComponent:PageNotFound,component:()=> <AdminVerification><AdminLayout><Outlet/></AdminLayout></AdminVerification>});
