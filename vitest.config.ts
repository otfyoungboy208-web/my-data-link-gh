import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
  resolve: {
    alias: [
      // Tests use an in-memory stand-in instead of the privileged database client.
      { find: "@/integrations/supabase/client.server", replacement: path.resolve(__dirname, "./src/test/fake-supabase.ts") },
      { find: "@", replacement: path.resolve(__dirname, "./src") },
    ],
  },
});
