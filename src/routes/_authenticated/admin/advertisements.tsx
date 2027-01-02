import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  Eye,
  ImagePlus,
  LoaderCircle,
  MousePointerClick,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { PageError, PageNotFound, EmptyState } from "@/components/page-state";
import { AdCard, adsQueryOptions } from "@/components/ad-slot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
import { adminDeleteAd, adminListAds, adminSaveAd } from "@/lib/ads.functions";
import {
  AD_IMAGE_MAX_BYTES,
  AD_IMAGE_TYPES,
  AD_PLACEMENTS,
  adInputSchema,
  adScheduleLabel,
  type AdPlacement,
} from "@/lib/ads";
import { formatDate } from "@/lib/format";
import { pageMeta } from "@/lib/seo";

const adminAdsOptions = queryOptions({
  queryKey: ["admin", "advertisements"],
  queryFn: () => adminListAds(),
});

export const Route = createFileRoute("/_authenticated/admin/advertisements")({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminAdsOptions),
  head: () => ({
    meta: pageMeta(
      "Admin Advertisements | My Data Link GH",
      "Create, schedule and measure the advertisements shown on the website.",
    ),
  }),
  errorComponent: PageError,
  notFoundComponent: PageNotFound,
  component: Page,
});

type AdminAd = Awaited<ReturnType<typeof adminListAds>>["ads"][number];
interface Draft {
  id: string | null;
  title: string;
  description: string;
  destinationUrl: string;
  placements: AdPlacement[];
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  imageBase64: string | null;
  imagePreview: string | null;
  removeImage: boolean;
}
const blank: Draft = {
  id: null,
  title: "",
  description: "",
  destinationUrl: "",
  placements: [],
  startsAt: "",
  endsAt: "",
  isActive: false,
  imageBase64: null,
  imagePreview: null,
  removeImage: false,
};

// <input type="datetime-local"> works in the administrator's own time zone.
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (value: string): string | null =>
  value ? new Date(value).toISOString() : null;
const toDraft = (ad: AdminAd): Draft => ({
  id: ad.id,
  title: ad.title,
  description: ad.description,
  destinationUrl: ad.destinationUrl,
  placements: ad.placements,
  startsAt: toLocalInput(ad.startsAt),
  endsAt: toLocalInput(ad.endsAt),
  isActive: ad.isActive,
  imageBase64: null,
  imagePreview: ad.imageUrl,
  removeImage: false,
});

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("The image could not be read."));
    reader.readAsDataURL(file);
  });
}
const badge = (label: string) =>
  label === "Live"
    ? "bg-success/10 text-success"
    : label === "Scheduled"
      ? "bg-info/10 text-info"
      : "bg-muted text-muted-foreground";

function Page() {
  const { data } = useSuspenseQuery(adminAdsOptions);
  const client = useQueryClient();
  const save = useServerFn(adminSaveAd);
  const remove = useServerFn(adminDeleteAd);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<AdminAd | null>(null);
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["admin", "advertisements"] });
    client.invalidateQueries({ queryKey: adsQueryOptions.queryKey });
  };

  const payload = (d: Draft) => ({
    id: d.id,
    title: d.title,
    description: d.description,
    destinationUrl: d.destinationUrl,
    placements: d.placements,
    startsAt: fromLocalInput(d.startsAt),
    endsAt: fromLocalInput(d.endsAt),
    isActive: d.isActive,
    imageBase64: d.imageBase64,
    removeImage: d.removeImage,
  });
  const saveMutation = useMutation({
    mutationFn: (d: Draft) => save({ data: payload(d) }),
    onSuccess: (_result, d) => {
      toast.success(d.id ? "Advertisement updated" : "Advertisement created");
      setDraft(null);
      setProblems([]);
      refresh();
    },
    onError: (error) =>
      toast.error("The advertisement was not saved", { description: error.message }),
  });
  const toggle = useMutation({
    mutationFn: (ad: AdminAd) =>
      save({ data: { ...payload(toDraft(ad)), isActive: !ad.isActive } }),
    onSuccess: (_r, ad) => {
      toast.success(ad.isActive ? "Advertisement switched off" : "Advertisement switched on");
      refresh();
    },
    onError: (error) =>
      toast.error("The advertisement was not changed", { description: error.message }),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Advertisement deleted");
      setDeleting(null);
      refresh();
    },
    onError: (error) =>
      toast.error("The advertisement was not deleted", { description: error.message }),
  });

  async function pickImage(file: File | undefined) {
    if (!file || !draft) return;
    if (!(AD_IMAGE_TYPES as readonly string[]).includes(file.type)) {
      toast.error("Upload a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > AD_IMAGE_MAX_BYTES) {
      toast.error("The image must be 2 MB or smaller.");
      return;
    }
    try {
      const url = await readFile(file);
      setDraft({
        ...draft,
        imageBase64: url.slice(url.indexOf(",") + 1),
        imagePreview: url,
        removeImage: false,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The image could not be read.");
    }
  }
  function submit() {
    if (!draft) return;
    const checked = adInputSchema.safeParse(payload(draft));
    if (!checked.success) {
      setProblems([...new Set(checked.error.issues.map((issue) => issue.message))]);
      return;
    }
    setProblems([]);
    saveMutation.mutate(draft);
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Advertisements</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Your own banners, shown in the places you choose. An advertisement appears only while it
            is switched on and inside its dates.
          </p>
        </div>
        {data.ready && !draft && (
          <Button
            onClick={() => {
              setDraft(blank);
              setProblems([]);
            }}
          >
            <Plus size={17} />
            New advertisement
          </Button>
        )}
      </div>

      {!data.ready && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-warning bg-warning/15 p-4 text-sm"
        >
          <strong>Advertisements are not switched on yet.</strong> The database change for this
          feature has not been applied. See database/part4 in the repository.
        </div>
      )}

      {draft && (
        <form
          className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          noValidate
        >
          <div className="surface-card grid gap-4 p-5">
            <h2 className="text-lg font-bold">
              {draft.id ? "Edit advertisement" : "New advertisement"}
            </h2>
            <div className="grid gap-2">
              <Label htmlFor="ad-title">Title</Label>
              <Input
                id="ad-title"
                maxLength={120}
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ad-description">Description</Label>
              <Textarea
                id="ad-description"
                rows={3}
                maxLength={500}
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ad-destination">Destination link</Label>
              <Input
                id="ad-destination"
                placeholder="/marketplace or https://…"
                maxLength={500}
                value={draft.destinationUrl}
                onChange={(e) => setDraft({ ...draft, destinationUrl: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                Where a tap takes the customer. Leave blank for a banner that does not link
                anywhere.
              </p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ad-image">Image</Label>
              <div className="flex flex-wrap items-center gap-3">
                <label
                  htmlFor="ad-image"
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-card px-4 text-sm font-semibold hover:bg-muted"
                >
                  <ImagePlus size={17} />
                  {draft.imagePreview ? "Replace image" : "Upload image"}
                </label>
                <input
                  id="ad-image"
                  type="file"
                  accept={AD_IMAGE_TYPES.join(",")}
                  className="sr-only"
                  onChange={(e) => {
                    pickImage(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                {draft.imagePreview && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        imageBase64: null,
                        imagePreview: null,
                        removeImage: true,
                      })
                    }
                  >
                    <Trash2 size={16} />
                    Remove image
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                JPG, PNG or WebP, up to 2 MB. A wide image works best.
              </p>
            </div>
            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium">Where it appears</legend>
              {AD_PLACEMENTS.map((place) => {
                const on = draft.placements.includes(place.id);
                return (
                  <label
                    key={place.id}
                    className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4"
                      checked={on}
                      onChange={() =>
                        setDraft({
                          ...draft,
                          placements: on
                            ? draft.placements.filter((p) => p !== place.id)
                            : [...draft.placements, place.id],
                        })
                      }
                    />
                    <span>
                      <span className="font-semibold">{place.label}</span>
                      <span className="block text-xs text-muted-foreground">{place.hint}</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="ad-start">Start date</Label>
                <Input
                  id="ad-start"
                  type="datetime-local"
                  value={draft.startsAt}
                  onChange={(e) => setDraft({ ...draft, startsAt: e.target.value })}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="ad-end">End date</Label>
                <Input
                  id="ad-end"
                  type="datetime-local"
                  value={draft.endsAt}
                  onChange={(e) => setDraft({ ...draft, endsAt: e.target.value })}
                />
              </div>
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">
              Leave a date blank for no limit. Times are in your device's time zone.
            </p>
            <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border p-3 text-sm font-semibold">
              <span>
                Switched on
                <span className="block text-xs font-normal text-muted-foreground">
                  Off keeps it as a draft that customers never see.
                </span>
              </span>
              <Switch
                aria-label="Switched on"
                checked={draft.isActive}
                onCheckedChange={(value) => setDraft({ ...draft, isActive: value })}
              />
            </label>
            {problems.length > 0 && (
              <ul
                role="alert"
                className="grid gap-1 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"
              >
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending && <LoaderCircle className="animate-spin" size={16} />}
                {draft.id
                  ? "Save changes"
                  : draft.isActive
                    ? "Publish advertisement"
                    : "Save draft"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDraft(null);
                  setProblems([]);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
          <div className="grid content-start gap-3">
            <h2 className="text-lg font-bold">Preview</h2>
            <p className="text-xs text-muted-foreground">
              This is how customers will see it. Nothing is published until you save.
            </p>
            <div data-testid="ad-preview">
              <AdCard
                preview
                placement="preview"
                ad={{
                  id: draft.id ?? "preview",
                  title: draft.title || "Your title appears here",
                  description: draft.description,
                  destinationUrl: draft.destinationUrl,
                  imageUrl: draft.imagePreview,
                }}
              />
            </div>
            <p className="text-xs font-semibold text-muted-foreground">On a phone</p>
            <div className="max-w-[20rem]">
              <AdCard
                preview
                placement="preview"
                ad={{
                  id: draft.id ?? "preview",
                  title: draft.title || "Your title appears here",
                  description: draft.description,
                  destinationUrl: draft.destinationUrl,
                  imageUrl: draft.imagePreview,
                }}
              />
            </div>
          </div>
        </form>
      )}

      {data.ready &&
        !draft &&
        (data.ads.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              title="No advertisements yet"
              description="Create your first advertisement to show a banner on the website."
            />
          </div>
        ) : (
          <ul className="mt-6 grid gap-4">
            {data.ads.map((ad) => {
              const label = adScheduleLabel({
                is_active: ad.isActive,
                starts_at: ad.startsAt,
                ends_at: ad.endsAt,
              });
              return (
                <li
                  key={ad.id}
                  data-testid="ad-row"
                  className="surface-card flex flex-col gap-4 p-4 sm:flex-row sm:items-center"
                >
                  {ad.imageUrl ? (
                    <img
                      src={ad.imageUrl}
                      alt=""
                      className="h-20 w-full rounded-lg object-cover sm:w-32"
                    />
                  ) : (
                    <div className="flex h-20 w-full items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground sm:w-32">
                      No image
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="break-words font-bold">{ad.title}</h2>
                      <span data-testid="ad-state" className={`status-pill ${badge(label)}`}>
                        {label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {ad.placements.length
                        ? ad.placements
                            .map((p) => AD_PLACEMENTS.find((x) => x.id === p)?.label ?? p)
                            .join(" · ")
                        : "No placement chosen"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {ad.startsAt ? `From ${formatDate(ad.startsAt)}` : "Starts immediately"} ·{" "}
                      {ad.endsAt ? `until ${formatDate(ad.endsAt)}` : "no end date"}
                    </p>
                    <p className="mt-2 flex flex-wrap gap-4 text-xs font-semibold">
                      <span className="inline-flex items-center gap-1" data-testid="ad-impressions">
                        <Eye size={14} />
                        {ad.impressions} views
                      </span>
                      <span className="inline-flex items-center gap-1" data-testid="ad-clicks">
                        <MousePointerClick size={14} />
                        {ad.clicks} clicks
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
                      {ad.isActive ? "On" : "Off"}
                      <Switch
                        aria-label={`${ad.isActive ? "Switch off" : "Switch on"} ${ad.title}`}
                        checked={ad.isActive}
                        disabled={toggle.isPending}
                        onCheckedChange={() => toggle.mutate(ad)}
                      />
                    </label>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setDraft(toDraft(ad));
                        setProblems([]);
                      }}
                    >
                      <Pencil size={15} />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setDeleting(ad)}
                    >
                      <Trash2 size={15} />
                      Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ))}

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(value) => {
          if (!value) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this advertisement?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleting?.title}”, its image and its view and click counts will be removed
              permanently. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (deleting) deleteMutation.mutate(deleting.id);
              }}
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete advertisement"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
