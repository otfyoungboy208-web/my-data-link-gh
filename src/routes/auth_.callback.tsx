import { useEffect, useState } from 'react';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { supabase } from '@/integrations/supabase/client';
import { BrandCenter } from '@/components/brand';
import { pageMeta } from '@/lib/seo';
export const Route = createFileRoute('/auth_/callback')({ head: () => ({ meta: pageMeta('Confirm Account | My Data Link GH','Confirm your secure account session.') }), component: Callback });
function Callback() { const navigate = useNavigate(); const [error,setError] = useState(''); useEffect(() => { supabase.auth.getUser().then(({data,error}) => { if(error || !data.user) setError('The link may have expired. Please sign in or request a new link.'); else navigate({to:'/dashboard',replace:true}); }); },[navigate]); return <main className="mx-auto max-w-md px-4 py-20 text-center"><BrandCenter /><h1 className="mt-8 text-xl font-bold">{error ? 'Check your account link' : 'Confirming your account…'}</h1><p className="mt-4 text-sm text-muted-foreground">{error || 'Please wait while we confirm your secure session.'}</p>{error && <Link to="/SignIn" className="mt-6 block font-bold underline">Return to sign in</Link>}</main>; }
