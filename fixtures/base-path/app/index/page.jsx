import { headers } from "next/headers";

// A page at `/index` that is rendered on request, beside a home page of the
// Pages Router that is prerendered: both functions have the id `/index`.
export default async function IndexPage() {
  const all = await headers();
  return <h1>Index, seen by {all.get("user-agent") ?? "unknown"}</h1>;
}
