import { useEffect, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff, ArrowRight, MailCheck, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { BrandCenter } from './brand';
import { PasskeySignIn } from './passkey-sign-in';
import { SocialSignInButtons } from './auth-buttons';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';

export function AccountForm({ mode }: { mode: 'signup' | 'signin' | 'forgot' | 'reset' | 'otp' }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [phone, setPhone] = useState('');
  const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [visible, setVisible] = useState(false);
  const [done, setDone] = useState(false); const [recovery, setRecovery] = useState(false); const [accepted, setAccepted] = useState(false);
  useEffect(() => { if (mode === 'reset') { const hash = new URLSearchParams(window.location.hash.slice(1)); supabase.auth.getUser().then(({ data }) => setRecovery(hash.get('type') === 'recovery' || Boolean(data.user))); } }, [mode]);
  const mutation = useMutation({ mutationFn: async () => {
    if (mode === 'signup') {
      if (password.length < 8 || password !== confirm) throw new Error('Use at least 8 characters and make both passwords match.');
      if (!/^0\d{9}$/.test(phone)) throw new Error('Enter a valid 10-digit Ghanaian phone number.');
      if (!accepted) throw new Error('Accept the terms to create your account.');
      const result = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password, options: { emailRedirectTo: `${window.location.origin}/auth/callback`, data: { full_name: name.trim(), phone } } });
      if (result.error) throw new Error(result.error.message.includes('Database') ? 'This phone number may already be registered. Use another number or sign in.' : result.error.message);
      if (result.data.user?.identities?.length === 0) throw new Error('This email is already registered. Please sign in.');
      if (result.data.session) await navigate({ to: '/dashboard' }); else setDone(true);
    } else if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }); if (error) throw error;
      await navigate({ to: '/dashboard' });
    } else if (mode === 'forgot') {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` }); if (error) throw error; setDone(true);
    } else if (mode === 'otp') {
      const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/callback` } }); if (error) throw error; setDone(true);
    } else {
      if (!recovery) throw new Error('Open the password recovery link sent to your email first.');
      if (password.length < 8 || password !== confirm) throw new Error('Use at least 8 characters and make both passwords match.');
      const { error } = await supabase.auth.updateUser({ password }); if (error) throw error; setDone(true);
    }
  }, onError: (error) => toast.error(error.message) });
  const title = mode === 'signup' ? 'Create your account' : mode === 'signin' ? 'Welcome back' : mode === 'forgot' ? 'Forgot your password?' : mode === 'otp' ? 'Sign in by email' : 'Set a new password';
  return <main className="min-h-screen bg-background px-4 py-10 sm:py-14"><div className="mx-auto max-w-md"><BrandCenter /><div className="surface-card mt-7 p-6 sm:p-8"><div className="text-center"><h1 className="text-2xl font-extrabold tracking-tight">{title}</h1><p className="mt-2 text-sm text-muted-foreground">Your Trusted Data Marketplace</p></div>
    {done ? <div className="py-8 text-center"><MailCheck className="mx-auto h-12 w-12 text-success" /><h2 className="mt-5 text-xl font-bold">{mode === 'reset' ? 'Password updated' : 'Check your email'}</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">{mode === 'reset' ? 'Your new password is ready. Sign in securely to continue.' : mode === 'signup' ? 'We sent a confirmation link. Verify your email before signing in. If you already have an account, use Sign in.' : 'If an account exists for this address, you will receive a secure link. Check your spam folder too.'}</p><Button asChild className="mt-6 w-full"><Link to="/SignIn">Go to sign in<ArrowRight /></Link></Button></div> : <>
      {['signup','signin'].includes(mode) && <><Link to="/buy" className="my-5 block rounded-xl bg-accent p-3 text-center text-xs font-medium">Want to buy now? <strong className="underline">Skip signup and purchase directly →</strong></Link><SocialSignInButtons /><div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or continue with email<span className="h-px flex-1 bg-border" /></div></>}
      <form className="mt-5 grid gap-4" onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }}>
        {mode === 'signup' && <><div className="grid gap-2"><Label htmlFor="full-name">Full name</Label><Input id="full-name" className="h-11" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} /></div><div className="grid gap-2"><Label htmlFor="phone">Phone number</Label><Input id="phone" className="h-11" inputMode="numeric" autoComplete="tel" placeholder="0241234567" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g,''))} maxLength={10} required /></div></>}
        {mode !== 'reset' && <div className="grid gap-2"><Label htmlFor="email">Email address</Label><Input id="email" className="h-11" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>}
        {['signup','signin','reset'].includes(mode) && <div className="grid gap-2"><div className="flex justify-between"><Label htmlFor="password">Password</Label>{mode === 'signin' && <Link to="/forgot-password" className="text-xs font-semibold">Forgot?</Link>}</div><div className="relative"><Input id="password" className="h-11 pr-12" type={visible ? 'text' : 'password'} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === 'signin' ? 1 : 8} /><button type="button" aria-label={visible ? 'Hide password' : 'Show password'} className="absolute right-3 top-3 text-muted-foreground" onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></div>}
        {['signup','reset'].includes(mode) && <div className="grid gap-2"><Label htmlFor="confirm-password">Confirm password</Label><Input id="confirm-password" className="h-11" type={visible ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} /><p className="text-xs text-muted-foreground">Use at least 8 characters.</p></div>}
        {mode === 'signup' && <label className="flex gap-2 text-xs leading-5"><input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} required /><span>I agree to the <Link to="/terms" className="underline">Terms</Link> and <Link to="/privacy" className="underline">Privacy Policy</Link>.</span></label>}
        <Button className="mt-1 h-12" type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'signin' ? 'Sign in' : mode === 'reset' ? 'Update password' : 'Send secure link'}<ArrowRight size={18} /></Button>
      </form>{mode === 'signin' && <PasskeySignIn />}{mode === 'signin' && <Link to="/otp-login" className="mt-4 block text-center text-xs font-semibold">Sign in with an email link instead</Link>}
    </>}
    <p className="mt-6 text-center text-sm text-muted-foreground">{mode === 'signup' ? <>Already have an account? <Link to="/SignIn" className="font-bold text-foreground">Sign in</Link></> : <>New to My Data Link GH? <Link to="/SignUp" className="font-bold text-foreground">Create account</Link></>}</p></div><p className="mt-6 flex justify-center gap-2 text-xs text-muted-foreground"><ShieldCheck size={14} />Secure account access · My Data Link GH</p><Link to="/marketplace" className="mt-5 block text-center text-xs text-muted-foreground">← Return to marketplace</Link></div></main>;
}
