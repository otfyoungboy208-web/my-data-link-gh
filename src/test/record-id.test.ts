import { describe, expect, it } from "vitest";
import { recordId } from "@/lib/record-id";

describe("database record IDs", () => {
  it("accepts the existing network IDs", () => {
    for (const id of [
      "10000000-0000-0000-0000-000000000001",
      "10000000-0000-0000-0000-000000000002",
      "10000000-0000-0000-0000-000000000003",
    ]) {
      expect(recordId.safeParse(id).success).toBe(true);
    }
  });
  it("accepts a randomly generated bundle ID", () => {
    expect(recordId.safeParse("a8231d35-f3e9-4699-911d-ba28a761516e").success).toBe(true);
  });
  it("rejects a blank value or a network name", () => {
    expect(recordId.safeParse("").success).toBe(false);
    expect(recordId.safeParse("mtn").success).toBe(false);
  });
});
