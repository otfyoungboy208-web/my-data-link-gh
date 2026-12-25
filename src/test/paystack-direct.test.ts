import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isValidPaystackSignature,
  paystack,
  PaystackError,
  returnOrigin,
} from "@/lib/paystack.server";

const KEY = "sk_test_example_key_for_tests_only";
const sign = (body: string, key = KEY) => createHmac("sha512", key).update(body).digest("hex");

describe("Direct Paystack account", () => {
  beforeEach(() => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", KEY);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("opens a checkout on Paystack itself with the business's own key", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: true,
            message: "ok",
            data: {
              access_code: "ac_1",
              authorization_url: "https://checkout.paystack.com/ac_1",
              reference: "order-1",
            },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const data = await paystack("transaction/initialize", {
      method: "POST",
      body: { email: "a@b.co", amount: 399, currency: "GHS", reference: "order-1" },
    });
    expect(data["access_code"]).toBe("ac_1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.paystack.co/transaction/initialize");
    const headers = init.headers as Record<string, string>;
    expect(headers["Authorization"]).toBe(`Bearer ${KEY}`);
    expect(headers["X-Connection-Api-Key"]).toBeUndefined();
    expect(JSON.parse(String(init.body)).amount).toBe(399);
  });

  it("never contacts Paystack when the key is missing", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      paystack("transaction/initialize", { method: "POST", body: {} }),
    ).rejects.toMatchObject({ code: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a refusal from Paystack as a failure, never as a checkout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ status: false, message: "Invalid key", code: "invalid_Key" }),
            { status: 401 },
          ),
      ),
    );
    await expect(
      paystack("transaction/initialize", { method: "POST", body: {} }),
    ).rejects.toBeInstanceOf(PaystackError);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              status: false,
              message: "Duplicate Transaction Reference",
              code: "duplicate_reference",
            }),
            { status: 400 },
          ),
      ),
    );
    await expect(
      paystack("transaction/initialize", { method: "POST", body: {} }),
    ).rejects.toMatchObject({ status: 400, code: "duplicate_reference" });
  });
});

describe("Paystack webhook signature", () => {
  const body = JSON.stringify({ event: "charge.success", data: { reference: "order-1" } });
  beforeEach(() => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", KEY);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("accepts a body signed with the account's secret key", () => {
    expect(isValidPaystackSignature(body, sign(body))).toBe(true);
  });
  it("rejects a missing, malformed or wrong-key signature", () => {
    expect(isValidPaystackSignature(body, null)).toBe(false);
    expect(isValidPaystackSignature(body, "")).toBe(false);
    expect(isValidPaystackSignature(body, "not-hex")).toBe(false);
    expect(isValidPaystackSignature(body, sign(body, "sk_test_someone_else"))).toBe(false);
  });
  it("rejects a body that was changed after signing", () => {
    expect(isValidPaystackSignature(body.replace("order-1", "order-2"), sign(body))).toBe(false);
  });
  it("rejects everything while no key is configured", () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");
    expect(isValidPaystackSignature(body, sign(body, ""))).toBe(false);
  });
});

describe("Vercel preview payment returns", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it("returns a preview customer to the same preview deployment only", () => {
    vi.stubEnv("VERCEL_URL", "my-data-link-gh-abc123.vercel.app");
    expect(returnOrigin("https://my-data-link-gh-abc123.vercel.app")).toBe(
      "https://my-data-link-gh-abc123.vercel.app",
    );
    expect(returnOrigin("https://someone-else.vercel.app")).toBe("https://mydatalinkgh.vercel.app");
  });
});
