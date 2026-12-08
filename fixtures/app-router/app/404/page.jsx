import { headers } from "next/headers";

// In the `app` folder `/404` is a route like any other, not the error page.
export default async function CodePage() {
  const list = await headers();
  return <h1>404, asked for by {list.get("user-agent") ?? "someone"}</h1>;
}
