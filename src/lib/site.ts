export const PRODUCTION_ORIGIN = "https://mydatalinkgh.vercel.app";

export function productionUrl(path = "/"): string {
  return new URL(path, `${PRODUCTION_ORIGIN}/`).toString();
}
