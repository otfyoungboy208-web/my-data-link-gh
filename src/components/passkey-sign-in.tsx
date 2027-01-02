import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Fingerprint, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getAdminOverview } from "@/lib/admin.functions";
export function PasskeySignIn() {
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  async function signIn() {
    setBusy(true);
    try {
      // Native Auth performs the ceremony and verifies its challenge on the server before issuing a session.
      const { error } = await supabase.auth.signInWithPasskey();
      if (error) throw error;
      try {
        await getAdminOverview();
      } catch {
        await supabase.auth.signOut();
        throw new Error("This passkey does not belong to an active administrator.");
      }
      await navigate({ to: "/admin", replace: true });
    } catch (error) {
      toast.error("Passkey sign-in did not finish", {
        description:
          error instanceof Error ? error.message : "Use your email and password instead.",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4">
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full"
        disabled={busy}
        onClick={signIn}
      >
        {busy ? <LoaderCircle className="animate-spin" size={17} /> : <Fingerprint size={18} />}Sign
        in with an admin passkey
      </Button>
      <p className="mt-2 text-center text-xs text-muted-foreground">
        Requires a registered passkey and native passkeys enabled on the existing sign-in service.
        Your password remains available.
      </p>
    </div>
  );
}
