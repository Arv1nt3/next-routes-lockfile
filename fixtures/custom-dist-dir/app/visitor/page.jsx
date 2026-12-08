import { headers } from "next/headers";

export default async function VisitorPage() {
  const list = await headers();
  return <h1>{list.get("user-agent")}</h1>;
}
