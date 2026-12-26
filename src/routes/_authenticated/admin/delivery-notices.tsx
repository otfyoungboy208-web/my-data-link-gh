import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { PageError, PageNotFound } from "@/components/page-state";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { deliveryNoticesOptions } from "@/lib/checkout-queries";
import { saveDeliveryNotices } from "@/lib/checkout.functions";
import { deliveryNoticesSchema, type DeliveryNotices } from "@/lib/delivery-notices";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/admin/delivery-notices")({
  loader: ({ context }) => context.queryClient.ensureQueryData(deliveryNoticesOptions),
  head: () => ({ meta: pageMeta("Admin Delivery Notices | My Data Link GH", "Set the delivery notice customers see before they pay.") }),
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
  component: Page,
});

const fields: Array<{ name: keyof DeliveryNotices; label: string }> = [
  { name: "mtn", label: "MTN notice" },
  { name: "telecel", label: "Telecel notice" },
  { name: "airteltigo", label: "AirtelTigo notice" },
];

function Page() {
  const { data } = useSuspenseQuery(deliveryNoticesOptions);
  const [form, setForm] = useState<DeliveryNotices>(data);
  const [errors, setErrors] = useState<Partial<Record<keyof DeliveryNotices, string>>>({});
  const [saved, setSaved] = useState<"idle" | "saved" | "failed">("idle");
  const client = useQueryClient();
  const save = useServerFn(saveDeliveryNotices);
  const mutation = useMutation({
    mutationFn: (values: DeliveryNotices) => save({ data: values }),
    onSuccess: (_result, values) => {
      client.setQueryData(deliveryNoticesOptions.queryKey, values);
      setSaved("saved");
      toast.success("Delivery notices saved");
    },
    onError: (error) => {
      setSaved("failed");
      toast.error("The notices could not be saved", { description: error instanceof Error ? error.message : "Please try again" });
    },
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = deliveryNoticesSchema.safeParse(form);
    if (!parsed.success) {
      const next: Partial<Record<keyof DeliveryNotices, string>> = {};
      for (const issue of parsed.error.issues) next[issue.path[0] as keyof DeliveryNotices] ??= issue.message;
      setErrors(next);
      setSaved("idle");
      return;
    }
    setErrors({});
    mutation.mutate(parsed.data);
  }

  return (
    <>
      <h1 className="text-3xl font-black">Delivery notices</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Customers see the notice for their network under “Estimated delivery” before they pay. Write only what you have confirmed. Leave a notice blank to show no estimate.</p>
      <form className="mt-6 grid gap-5" onSubmit={submit} noValidate>
        <section className="surface-card grid gap-5 p-5">
          {fields.map((field) => (
            <div key={field.name} className="grid gap-2">
              <Label htmlFor={`notice-${field.name}`}>{field.label}</Label>
              <Textarea id={`notice-${field.name}`} rows={3} maxLength={300} value={form[field.name]} aria-invalid={Boolean(errors[field.name])} onChange={(event) => { setForm((current) => ({ ...current, [field.name]: event.target.value })); setSaved("idle"); }} />
              {errors[field.name] ? <p className="text-sm text-destructive">{errors[field.name]}</p> : <p className="text-xs text-muted-foreground">{form[field.name].length}/300 characters</p>}
            </div>
          ))}
        </section>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" size="lg" disabled={mutation.isPending}>{mutation.isPending ? <><LoaderCircle className="animate-spin" />Saving…</> : "Save delivery notices"}</Button>
          <p aria-live="polite" className="text-sm">{saved === "saved" && <span className="text-success">Saved. Customers now see these notices before paying.</span>}{saved === "failed" && <span className="text-destructive">Not saved. Please try again.</span>}</p>
        </div>
      </form>
    </>
  );
}
