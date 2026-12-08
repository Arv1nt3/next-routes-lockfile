import { headers } from "next/headers";

// A metadata file that is rendered on request. Next.js 16.2 hands an adapter
// no output for it, so it is known from the routes manifest of the build.
export default async function manifest() {
  const all = await headers();
  return { name: all.get("host") ?? "app", start_url: "/" };
}
