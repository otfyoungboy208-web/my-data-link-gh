import {createFileRoute,notFound} from '@tanstack/react-router';
import {useSuspenseQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {useServerFn} from '@tanstack/react-start';
import {useState} from 'react';
import {toast} from 'sonner';
import {DashboardLayout} from '@/components/dashboard-layout';
import {PageError,PageNotFound,Status} from '@/components/page-state';
import {Textarea} from '@/components/ui/textarea';
import {Button} from '@/components/ui/button';
import {ticketOptions} from '@/lib/customer-queries';
import {replyTicket} from '@/lib/support.functions';
import {formatDate} from '@/lib/format';
import {pageMeta} from '@/lib/seo';
export const Route=createFileRoute('/_authenticated/support_/$id')({loader:async({context,params})=>{const t=await context.queryClient.ensureQueryData(ticketOptions(params.id));if(!t)throw notFound();},head:()=>({meta:pageMeta('Support Conversation | My Data Link GH','Follow your support ticket and send a reply.')}),errorComponent:PageError,notFoundComponent:PageNotFound,component:Page});
function Page(){const {id}=Route.useParams();const {data}=useSuspenseQuery(ticketOptions(id));const [message,setMessage]=useState('');const client=useQueryClient();const reply=useServerFn(replyTicket);const mutation=useMutation({mutationFn:()=>reply({data:{id,message}}),onSuccess:()=>{setMessage('');client.invalidateQueries({queryKey:['customer','ticket',id]});},onError:e=>toast.error(e.message)});if(!data)return null;return <DashboardLayout title={data.ticket.subject} description={data.ticket.reference}><div className="surface-card p-6"><Status value={data.ticket.status}/><div className="my-6 grid gap-4">{data.messages?.map(m=><article key={m.id} className={`rounded-xl p-4 ${m.sender_role==='admin'?'bg-accent':'bg-muted'}`}><p className="text-xs font-bold uppercase">{m.sender_role==='admin'?'Support team':'Customer'} · {formatDate(m.created_at)}</p><p className="mt-3 whitespace-pre-wrap text-sm leading-6">{m.message}</p></article>)}</div>{data.ticket.status!=='closed'&&<form className="grid gap-3" onSubmit={e=>{e.preventDefault();mutation.mutate();}}><label className="grid gap-2 text-sm">Reply<Textarea rows={4} value={message} onChange={e=>setMessage(e.target.value)} required minLength={2}/></label><Button disabled={mutation.isPending}>{mutation.isPending?'Sending…':'Send reply'}</Button></form>}</div></DashboardLayout>;}
