import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Fingerprint, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageError, PageNotFound } from "@/components/page-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  beginPasskeyRegistration,
  finishPasskeyRegistration,
  listPasskeys,
  removePasskey,
} from "@/lib/passkeys.functions";
import { formatDate } from "@/lib/format";
const options = queryOptions({ queryKey: ["admin", "passkeys"], queryFn: () => listPasskeys() });
export const Route = createFileRoute("/_authenticated/admin/security")({
  loader: ({ context }) => context.queryClient.ensureQueryData(options),
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
  component: Page,
});
function Page() {
  const { data } = useSuspenseQuery(options);
  const client = useQueryClient();
  const [name, setName] = useState("My device");
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
  const add = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Give your passkey a name.");
      const { browserSupportsWebAuthn, startRegistration } =
        await import("@simplewebauthn/browser");
      if (!browserSupportsWebAuthn())
        throw new Error(
          "This browser does not support passkeys. Use a supported browser on your device.",
        );
      const request = await beginPasskeyRegistration();
      const response = await startRegistration({ optionsJSON: request.options });
      return finishPasskeyRegistration({
        data: { challengeId: request.challengeId, name: name.trim(), response },
      });
    },
    onSuccess: () => {
      toast.success("Passkey registered");
      client.invalidateQueries({ queryKey: options.queryKey });
    },
    onError: (e) => toast.error("Passkey was not registered", { description: e.message }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => removePasskey({ data: { id } }),
    onSuccess: () => {
      setDeleting(null);
      toast.success("Passkey removed");
      client.invalidateQueries({ queryKey: options.queryKey });
    },
    onError: (e) => toast.error("Passkey was not removed", { description: e.message }),
  });
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl font-black">Security & passkeys</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        A passkey lets your device securely prove it's you. Face ID, Touch ID, Windows Hello or your
        device PIN may be offered by your browser.
      </p>
      <div className="mt-6 rounded-2xl border bg-accent p-5">
        <h2 className="flex items-center gap-2 font-bold">
          <ShieldCheck size={19} />
          Your existing sign-in stays available
        </h2>
        <p className="mt-2 text-sm leading-6">
          Passkeys are optional. Keep your account email accessible and your password safe. If you
          lose a device, sign in with your email and password, then remove its passkey here.
        </p>
        <p className="mt-2 text-sm">
          Forgot your password? Use the{" "}
          <Link to="/forgot-password" className="font-bold underline">
            existing password recovery page
          </Link>
          . No new recovery account or administrator role is created.
        </p>
      </div>
      {!data.ready ? (
        <p role="alert" className="mt-6 rounded-xl border p-4 text-sm">
          Passkeys are not set up in the database yet. Your existing sign-in is unchanged.
        </p>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate();
            }}
            className="surface-card mt-6 grid gap-3 p-5"
          >
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Fingerprint />
              Add a passkey
            </h2>
            <Label htmlFor="passkey-name">Device name</Label>
            <Input
              id="passkey-name"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              placeholder="For example, my laptop"
            />
            <p className="text-xs text-muted-foreground">
              This passkey will be tied to this website address. Your face and fingerprints never
              leave your device or get stored by My Data Link GH.
            </p>
            <Button className="justify-self-start" disabled={add.isPending}>
              <Plus size={16} />
              {add.isPending ? "Waiting for your device…" : "Register passkey"}
            </Button>
          </form>
          <section className="mt-6">
            <h2 className="text-lg font-bold">Your passkeys</h2>
            {data.passkeys.length ? (
              <ul className="mt-3 grid gap-3">
                {data.passkeys.map((p) => (
                  <li key={p.id} className="surface-card flex flex-wrap items-center gap-3 p-4">
                    <Fingerprint className="text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold">{p.name}</h3>
                      <p className="break-words text-xs text-muted-foreground">
                        {p.site}
                        {p.synced ? " · Synced passkey" : ""}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Added {formatDate(p.createdAt)} ·{" "}
                        {p.lastUsedAt ? `Last used ${formatDate(p.lastUsedAt)}` : "Not used yet"}
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      className="text-destructive"
                      onClick={() => setDeleting({ id: p.id, name: p.name })}
                    >
                      <Trash2 size={16} />
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
                No passkeys registered. Your password sign-in still works.
              </p>
            )}
          </section>
        </>
      )}
      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(value) => {
          if (!value) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this passkey?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.name}” will no longer sign in to this account. Your password and other
              passkeys will still work.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep passkey</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove.mutate(deleting.id);
              }}
            >
              Remove passkey
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
