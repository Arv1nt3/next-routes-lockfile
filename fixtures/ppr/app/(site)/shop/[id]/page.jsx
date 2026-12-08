import { Suspense } from "react";
import { cookies } from "next/headers";

export function generateStaticParams() {
  return [{ id: "1" }, { id: "2" }];
}

async function Cart() {
  const store = await cookies();
  return <p>{store.get("cart")?.value ?? "empty"}</p>;
}

async function Item({ params }) {
  const { id } = await params;
  return <h1>Item {id}</h1>;
}

export default function ShopPage({ params }) {
  return (
    <main>
      <Suspense fallback={<h1>Item</h1>}>
        <Item params={params} />
      </Suspense>
      <Suspense fallback={<p>Loading</p>}>
        <Cart />
      </Suspense>
    </main>
  );
}
