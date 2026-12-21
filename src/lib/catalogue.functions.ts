import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { createPublicSupabase } from "./public-supabase.server";

const bundleColumns = "id,network_id,slug,name,size_label,capacity_mb,price_pesewas,compare_at_pesewas,validity,description,featured,popular,provider_sku,sort_order";

export const getCatalogue = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = createPublicSupabase();
  const [networksResult, bundlesResult] = await Promise.all([
    supabase.from("networks").select("id,slug,name,description,sort_order").eq("active", true).order("sort_order"),
    supabase.from("bundles").select(bundleColumns).eq("active", true).order("sort_order").order("capacity_mb"),
  ]);
  if (networksResult.error) throw new Error(networksResult.error.message);
  if (bundlesResult.error) throw new Error(bundlesResult.error.message);
  return { networks: networksResult.data, bundles: bundlesResult.data };
});

export const getPublicBundle = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ slug: z.string().min(2).max(100) }).parse(data))
  .handler(async ({ data }) => {
    const supabase = createPublicSupabase();
    const { data: bundle, error } = await supabase.from("bundles").select(bundleColumns).eq("slug", data.slug).eq("active", true).maybeSingle();
    if (error) throw new Error(error.message);
    if (!bundle) return null;
    const { data: network, error: networkError } = await supabase.from("networks").select("id,slug,name,description,sort_order").eq("id", bundle.network_id).eq("active", true).single();
    if (networkError) throw new Error(networkError.message);
    return { bundle, network };
  });

export const getRequestOrigin = createServerFn({ method: "GET" }).handler(() => {
  const request = getRequest();
  const url = new URL(request.url);
  const sandboxHost = url.hostname === "localhost" ? request.headers.get("x-forwarded-host") : null;
  return sandboxHost ? `https://${sandboxHost}` : url.origin;
});

export const getCommerceAvailability=createServerFn({method:'GET'}).handler(async()=>{const client=createPublicSupabase();const {data,error}=await client.from('commerce_configuration').select('enabled').eq('id',true).single();if(error)throw new Error(error.message);return {enabled:data.enabled};});
