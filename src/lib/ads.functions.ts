import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { audit } from "./admin.server";
import { requirePart4Admin } from "./part4-auth.server";
import { isMissingSchema, part4Admin } from "./part4-db.server";
import {
  AD_BUCKET,
  AD_IMAGE_MAX_BYTES,
  AD_IMAGE_TYPES,
  adInputSchema,
  detectImageType,
  isAdLive,
  type AdPlacement,
  type PublicAd,
} from "./ads";

interface AdRow {
  id: string;
  title: string;
  description: string;
  image_path: string | null;
  destination_url: string;
  placements: AdPlacement[];
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

const SIGNED_URL_SECONDS = 60 * 60 * 6;

async function signImages(paths: Array<string | null>): Promise<Map<string, string>> {
  const wanted = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const urls = new Map<string, string>();
  if (!wanted.length) return urls;
  const db = await part4Admin();
  const { data, error } = await db.storage
    .from(AD_BUCKET)
    .createSignedUrls(wanted, SIGNED_URL_SECONDS);
  if (error) {
    console.error("Advertisement images could not be signed", error.message);
    return urls;
  }
  for (const item of data ?? [])
    if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  return urls;
}

/** Public: only advertisements that are switched on and inside their dates, with short-lived image links. */
export const getActiveAds = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicAd[]> => {
    try {
      const db = await part4Admin();
      const { data, error } = await db
        .from("advertisements")
        .select("*")
        .eq("is_active", true)
        .order("sort_order")
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) {
        if (!isMissingSchema(error)) console.error("Advertisements unavailable", error.message);
        return [];
      }
      const live = ((data ?? []) as AdRow[]).filter((ad) => isAdLive(ad));
      const urls = await signImages(live.map((ad) => ad.image_path));
      return live.map((ad) => ({
        id: ad.id,
        title: ad.title,
        description: ad.description,
        destinationUrl: ad.destination_url,
        imageUrl: ad.image_path ? (urls.get(ad.image_path) ?? null) : null,
        placements: ad.placements,
      }));
    } catch (error) {
      console.error("Advertisements unavailable", error instanceof Error ? error.message : error);
      return [];
    }
  },
);

/** Public: counts a view or a click. The database ignores advertisements that are off or out of date. */
export const trackAdEvent = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ id: z.string().uuid(), kind: z.enum(["impression", "click"]) }).parse(d),
  )
  .handler(async ({ data }) => {
    try {
      const db = await part4Admin();
      const { data: counted, error } = await db.rpc("record_advertisement_event", {
        p_advertisement_id: data.id,
        p_kind: data.kind,
      });
      if (error) return { counted: false };
      return { counted: counted === true };
    } catch {
      return { counted: false };
    }
  });

export const adminListAds = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    const db = await part4Admin();
    const { data, error } = await db
      .from("advertisements")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) {
      if (isMissingSchema(error)) return { ready: false as const, ads: [] };
      throw new Error(error.message);
    }
    const rows = (data ?? []) as AdRow[];
    const totals = new Map<string, { impressions: number; clicks: number }>();
    if (rows.length) {
      const { data: stats, error: statsError } = await db
        .from("advertisement_stats")
        .select("advertisement_id,impressions,clicks")
        .in(
          "advertisement_id",
          rows.map((r) => r.id),
        );
      if (statsError) throw new Error(statsError.message);
      for (const s of (stats ?? []) as Array<{
        advertisement_id: string;
        impressions: number;
        clicks: number;
      }>) {
        const t = totals.get(s.advertisement_id) ?? { impressions: 0, clicks: 0 };
        t.impressions += Number(s.impressions);
        t.clicks += Number(s.clicks);
        totals.set(s.advertisement_id, t);
      }
    }
    const urls = await signImages(rows.map((r) => r.image_path));
    return {
      ready: true as const,
      ads: rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        destinationUrl: r.destination_url,
        placements: r.placements,
        startsAt: r.starts_at,
        endsAt: r.ends_at,
        isActive: r.is_active,
        imageUrl: r.image_path ? (urls.get(r.image_path) ?? null) : null,
        hasImage: Boolean(r.image_path),
        impressions: totals.get(r.id)?.impressions ?? 0,
        clicks: totals.get(r.id)?.clicks ?? 0,
        updatedAt: r.updated_at,
      })),
    };
  });

async function ensureBucket() {
  const db = await part4Admin();
  const { error } = await db.storage.createBucket(AD_BUCKET, {
    public: false,
    fileSizeLimit: AD_IMAGE_MAX_BYTES,
    allowedMimeTypes: [...AD_IMAGE_TYPES],
  });
  if (error && !/exist/i.test(error.message))
    throw new Error("Image storage is not available: " + error.message);
  if (error) {
    const { error: updateError } = await db.storage.updateBucket(AD_BUCKET, {
      public: false,
      fileSizeLimit: AD_IMAGE_MAX_BYTES,
      allowedMimeTypes: [...AD_IMAGE_TYPES],
    });
    if (updateError)
      throw new Error("The advertisement bucket could not be secured: " + updateError.message);
  }
}

const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

export const adminSaveAd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => adInputSchema.parse(d))
  .handler(async ({ data, context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    const db = await part4Admin();
    let current: AdRow | null = null;
    if (data.id) {
      const { data: row, error } = await db
        .from("advertisements")
        .select("*")
        .eq("id", data.id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) throw new Error("This advertisement no longer exists.");
      current = row as AdRow;
    }
    const id = current?.id ?? crypto.randomUUID();
    let imagePath = current?.image_path ?? null;
    let uploaded: string | null = null;
    if (data.imageBase64) {
      const bytes = Uint8Array.from(Buffer.from(data.imageBase64, "base64"));
      if (bytes.length === 0 || bytes.length > AD_IMAGE_MAX_BYTES)
        throw new Error("The image must be 2 MB or smaller.");
      const type = detectImageType(bytes);
      if (!type) throw new Error("Upload a JPG, PNG or WebP image.");
      await ensureBucket();
      uploaded = `${id}/${crypto.randomUUID()}.${extensions[type]}`;
      const { error } = await db.storage
        .from(AD_BUCKET)
        .upload(uploaded, bytes, { contentType: type, upsert: false });
      if (error) throw new Error("The image could not be stored: " + error.message);
      imagePath = uploaded;
    } else if (data.removeImage) imagePath = null;

    const values = {
      title: data.title,
      description: data.description,
      destination_url: data.destinationUrl,
      placements: data.placements,
      starts_at: data.startsAt ? new Date(data.startsAt).toISOString() : null,
      ends_at: data.endsAt ? new Date(data.endsAt).toISOString() : null,
      is_active: data.isActive,
      image_path: imagePath,
    };
    const result = current
      ? await db.from("advertisements").update(values).eq("id", id)
      : await db.from("advertisements").insert({ id, ...values, created_by: context.userId });
    if (result.error) {
      if (uploaded) await db.storage.from(AD_BUCKET).remove([uploaded]);
      throw new Error(
        isMissingSchema(result.error)
          ? "Advertisements are not set up in the database yet."
          : result.error.message,
      );
    }
    if (current?.image_path && current.image_path !== imagePath)
      await db.storage.from(AD_BUCKET).remove([current.image_path]);
    await audit(
      context.userId,
      current ? "admin.advertisement.update" : "admin.advertisement.create",
      "advertisement",
      id,
      {
        title: data.title,
        active: data.isActive,
      },
    );
    return { ok: true, id };
  });

export const adminDeleteAd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requirePart4Admin(context.supabase, context.userId);
    const db = await part4Admin();
    const { data: row, error } = await db
      .from("advertisements")
      .select("id,title,image_path")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return { ok: true };
    const { error: deleteError } = await db.from("advertisements").delete().eq("id", data.id);
    if (deleteError) throw new Error(deleteError.message);
    if (row.image_path) await db.storage.from(AD_BUCKET).remove([row.image_path as string]);
    await audit(context.userId, "admin.advertisement.delete", "advertisement", data.id, {
      title: row.title as string,
    });
    return { ok: true };
  });
