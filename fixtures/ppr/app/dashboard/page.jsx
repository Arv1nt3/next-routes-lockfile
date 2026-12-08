import { Suspense } from "react";
import { cookies } from "next/headers";

async function Greeting() {
  const store = await cookies();
  return <p>Hello {store.get("user")?.value ?? "stranger"}</p>;
}

export default function DashboardPage() {
  return (
    <main>
      <h1>Dashboard</h1>
      <Suspense fallback={<p>Loading</p>}>
        <Greeting />
      </Suspense>
    </main>
  );
}
