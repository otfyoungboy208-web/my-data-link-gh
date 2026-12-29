import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageError, PageNotFound } from "@/components/page-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { footerQueryOptions } from "@/components/site-footer";
import { saveFooterSettings } from "@/lib/footer.functions";
import { footerSettingsSchema, type FooterLink, type FooterSettings } from "@/lib/footer-settings";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/admin/footer")({
  loader: ({ context }) => context.queryClient.ensureQueryData(footerQueryOptions),
  head: () => ({
    meta: pageMeta(
      "Admin Footer & Contact Settings | My Data Link GH",
      "Manage the footer and contact details shown on the website.",
    ),
  }),
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
  component: Page,
});

type TextField = Exclude<keyof FooterSettings, "quickLinks" | "networkLinks">;
const contactFields: Array<{ name: TextField; label: string; hint?: string; type?: string }> = [
  {
    name: "logoUrl",
    label: "Logo image address",
    hint: "Leave as /logo.png to use the current logo.",
  },
  { name: "supportEmail", label: "Support email", type: "email" },
  {
    name: "whatsappUrl",
    label: "WhatsApp link",
    hint: "For example https://wa.me/233XXXXXXXXX. Leave blank to hide the WhatsApp button.",
  },
  {
    name: "whatsappCommunityUrl",
    label: "WhatsApp Community link",
    hint: "Opened by the floating WhatsApp button, for example https://chat.whatsapp.com/…. Leave blank to use the WhatsApp link above; with both blank the button is hidden.",
  },
  { name: "location", label: "Location" },
  { name: "hours", label: "Opening hours" },
  { name: "copyright", label: "Copyright line", hint: "The year is added automatically in front." },
];
const socialFields: Array<{ name: TextField; label: string }> = [
  { name: "facebookUrl", label: "Facebook link" },
  { name: "instagramUrl", label: "Instagram link" },
  { name: "xUrl", label: "X (Twitter) link" },
  { name: "tiktokUrl", label: "TikTok link" },
];

function LinkEditor({
  title,
  links,
  onChange,
  errors,
}: {
  title: string;
  links: FooterLink[];
  onChange: (links: FooterLink[]) => void;
  errors: string | undefined;
}) {
  return (
    <fieldset className="surface-card p-5">
      <legend className="px-1 text-base font-bold">{title}</legend>
      <div className="grid gap-3">
        {links.map((item, index) => (
          <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <Input
              aria-label={`${title} ${index + 1} label`}
              placeholder="Label"
              value={item.label}
              onChange={(event) =>
                onChange(
                  links.map((row, i) =>
                    i === index ? { ...row, label: event.target.value } : row,
                  ),
                )
              }
            />
            <Input
              aria-label={`${title} ${index + 1} address`}
              placeholder="/page or https://…"
              value={item.href}
              onChange={(event) =>
                onChange(
                  links.map((row, i) => (i === index ? { ...row, href: event.target.value } : row)),
                )
              }
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Remove ${item.label || "link"}`}
              onClick={() => onChange(links.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        {links.length === 0 && <p className="text-sm text-muted-foreground">No links yet.</p>}
      </div>
      {errors && <p className="mt-3 text-sm text-destructive">{errors}</p>}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mt-4"
        disabled={links.length >= 8}
        onClick={() => onChange([...links, { label: "", href: "/" }])}
      >
        <Plus className="h-4 w-4" />
        Add link
      </Button>
    </fieldset>
  );
}

function Page() {
  const { data } = useSuspenseQuery(footerQueryOptions);
  const [form, setForm] = useState<FooterSettings>(data);
  const [errors, setErrors] = useState<Partial<Record<keyof FooterSettings, string>>>({});
  const [saved, setSaved] = useState<"idle" | "saved" | "failed">("idle");
  const client = useQueryClient();
  const save = useServerFn(saveFooterSettings);
  const mutation = useMutation({
    mutationFn: (values: FooterSettings) => save({ data: values }),
    onSuccess: (_result, values) => {
      client.setQueryData(footerQueryOptions.queryKey, values);
      setSaved("saved");
      toast.success("Footer and contact details saved");
    },
    onError: (error) => {
      setSaved("failed");
      toast.error("The details could not be saved", {
        description: error instanceof Error ? error.message : "Please try again",
      });
    },
  });
  const set = <K extends keyof FooterSettings>(name: K, value: FooterSettings[K]) => {
    setForm((current) => ({ ...current, [name]: value }));
    setSaved("idle");
  };

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = footerSettingsSchema.safeParse(form);
    if (!parsed.success) {
      const next: Partial<Record<keyof FooterSettings, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FooterSettings;
        next[key] ??= issue.message;
      }
      setErrors(next);
      setSaved("idle");
      toast.error("Please correct the highlighted details");
      return;
    }
    setErrors({});
    mutation.mutate(parsed.data);
  }

  const field = ({
    name,
    label,
    hint,
    type,
  }: {
    name: TextField;
    label: string;
    hint?: string;
    type?: string;
  }) => (
    <div key={name} className="grid gap-2">
      <Label htmlFor={`footer-${name}`}>{label}</Label>
      <Input
        id={`footer-${name}`}
        type={type ?? "text"}
        value={form[name]}
        aria-invalid={Boolean(errors[name])}
        onChange={(event) => set(name, event.target.value)}
      />
      {errors[name] ? (
        <p className="text-sm text-destructive">{errors[name]}</p>
      ) : (
        hint && <p className="text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );

  return (
    <>
      <h1 className="text-3xl font-black">Footer & contact settings</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        These details appear at the bottom of every public and customer page.
      </p>
      <form className="mt-6 grid gap-5" onSubmit={submit} noValidate>
        <section className="surface-card grid gap-4 p-5">
          <h2 className="text-base font-bold">Brand and contact</h2>
          <div className="grid gap-2">
            <Label htmlFor="footer-description">Description</Label>
            <Textarea
              id="footer-description"
              rows={3}
              value={form.description}
              aria-invalid={Boolean(errors.description)}
              onChange={(event) => set("description", event.target.value)}
            />
            {errors.description && <p className="text-sm text-destructive">{errors.description}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">{contactFields.map(field)}</div>
        </section>
        <LinkEditor
          title="Quick links"
          links={form.quickLinks}
          onChange={(links) => set("quickLinks", links)}
          errors={errors.quickLinks}
        />
        <LinkEditor
          title="Network bundle links"
          links={form.networkLinks}
          onChange={(links) => set("networkLinks", links)}
          errors={errors.networkLinks}
        />
        <section className="surface-card grid gap-4 p-5">
          <h2 className="text-base font-bold">Social links</h2>
          <p className="-mt-2 text-xs text-muted-foreground">Leave a link blank to hide it.</p>
          <div className="grid gap-4 sm:grid-cols-2">{socialFields.map(field)}</div>
        </section>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" size="lg" disabled={mutation.isPending}>
            {mutation.isPending ? (
              <>
                <LoaderCircle className="animate-spin" />
                Saving…
              </>
            ) : (
              "Save footer details"
            )}
          </Button>
          <p aria-live="polite" className="text-sm">
            {saved === "saved" && (
              <span className="text-success">Saved. The footer now shows these details.</span>
            )}
            {saved === "failed" && (
              <span className="text-destructive">Not saved. Please try again.</span>
            )}
          </p>
        </div>
      </form>
    </>
  );
}
