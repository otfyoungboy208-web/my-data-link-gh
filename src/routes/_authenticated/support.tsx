import {createFileRoute,Link} from '@tanstack/react-router';
import {useSuspenseQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {useServerFn} from '@tanstack/react-start';
import {useState} from 'react';
import {toast} from 'sonner';
import {DashboardLayout} from '@/components/dashboard-layout';
import {PageError,PageNotFound,EmptyState,Status} from '@/components/page-state';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Button} from '@/components/ui/button';
import {recordsOptions} from '@/lib/customer-queries';
import {createTicket} from '@/lib/support.functions';
import {formatDate} from '@/lib/format';
import {pageMeta} from '@/lib/seo';
export const Route=createFileRoute('/_authenticated/support')({loader:({context})=>context.queryClient.ensureQueryData(recordsOptions('support_tickets')),head:()=>({meta:pageMeta('Support | My Data Link GH','Open a support ticket and follow your conversation.')}),errorComponent:PageError,notFoundComponent:PageNotFound,component:Page});
function Page(){const {data}=useSuspenseQuery(recordsOptions('support_tickets'));const [subject,setSubject]=useState('');const [message,setMessage]=useState('');const client=useQueryClient();const create=useServerFn(createTicket);const navigate=Route.useNavigate();const mutation=useMutation({mutationFn:()=>create({data:{subject,message}}),onSuccess:r=>{client.invalidateQueries({queryKey:['customer']});navigate({to:'/support/$id',params:{id:r.id}});},onError:e=>toast.error(e.message)});return <DashboardLayout title="Help & support" description="Your messages and the team's replies stay together."><div className="grid gap-6 lg:grid-cols-2"><form className="surface-card grid content-start gap-4 p-6" onSubmit={e=>{e.preventDefault();mutation.mutate();}}><h2 className="text-lg font-bold">Create support ticket</h2><label className="grid gap-2 text-sm">Subject<Input placeholder="What do you need help with?" value={subject} onChange={e=>setSubject(e.target.value)} required minLength={3}/></label><label className="grid gap-2 text-sm">Message<Textarea rows={6} placeholder="Include your order reference if applicable." value={message} onChange={e=>setMessage(e.target.value)} required minLength={10}/></label><Button disabled={mutation.isPending}>{mutation.isPending?'Sending…':'Create ticket'}</Button></form><section className="surface-card p-6"><h2 className="mb-5 text-lg font-bold">Your tickets</h2>{data.rows.length?data.rows.map(t=>'subject' in t?<Link key={t.id} to="/support/$id" params={{id:t.id}} className="block border-b py-4"><div className="flex justify-between gap-3"><h3 className="font-semibold">{t.subject}</h3><Status value={t.status}/></div><p className="mt-2 text-xs text-muted-foreground">{t.reference} · {formatDate(t.created_at)}</p></Link>:null):<EmptyState title="No support tickets" description="Open a ticket whenever you need help."/>}</section></div></DashboardLayout>;}
