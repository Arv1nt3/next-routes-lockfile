export const revalidate = 60;

export function generateStaticParams() {
  return [{ id: "1" }, { id: "2" }, { id: "3" }];
}

export default async function ProductPage({ params }) {
  const { id } = await params;
  return <h1>Product {id}</h1>;
}
