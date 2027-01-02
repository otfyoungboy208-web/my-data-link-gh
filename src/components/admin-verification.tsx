import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/auth-context";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
/** Keeps admin content out of the page on sign-out, and honours account MFA when it is configured. */
export function AdminVerification({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const [checking, setChecking] = useState(true);
  const [factor, setFactor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setChecking(true);
    if (!user) {
      setChecking(false);
      return;
    }
    supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(async ({ data, error }) => {
      if (!active) return;
      if (error) {
        setError(error.message);
        setChecking(false);
        return;
      }
      if (data?.nextLevel === "aal2" && data.currentLevel !== "aal2") {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        if (!active) return;
        const totp = factors?.totp.find((f) => f.status === "verified");
        setFactor(totp?.id ?? null);
        if (!totp)
          setError(
            "Complete your configured second verification method before opening administration.",
          );
      }
      setChecking(false);
    });
    return () => {
      active = false;
    };
  }, [user]);
  if (loading || checking)
    return <p className="p-10 text-center">Verifying administrator session…</p>;
  if (!user)
    return (
      <p className="p-10 text-center">
        Signed out.{" "}
        <a href="/SignIn" className="underline">
          Sign in
        </a>
      </p>
    );
  if (factor || error)
    return (
      <form
        className="surface-card mx-auto my-16 grid max-w-md gap-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!factor) return;
          setBusy(true);
          const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor, code });
          setBusy(false);
          if (error) setError(error.message);
          else {
            setError("");
            setFactor(null);
            window.location.reload();
          }
        }}
      >
        <h1 className="text-xl font-bold">Administrator verification</h1>
        <p className="text-sm text-muted-foreground">
          Your account has two-step verification enabled. Enter the code from your authenticator
          app.
        </p>
        <Input
          aria-label="Authenticator code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button disabled={busy || code.length !== 6}>Verify</Button>
      </form>
    );
  return <>{children}</>;
}
