import { cookies } from "next/headers";

export default async function AccountPage() {
  const store = await cookies();
  return <h1>Account of {store.get("user")?.value ?? "nobody"}</h1>;
}
