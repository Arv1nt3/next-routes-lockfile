// An index file on the edge runtime: Next.js names its function `/shop/index`
// or `/shop`, depending on its version and on the bundler.
export const config = { runtime: "experimental-edge" };

export function getServerSideProps() {
  return { props: { runtime: "edge" } };
}

export default function ShopPage({ runtime }) {
  return <h1>Shop, rendered on the {runtime} runtime</h1>;
}
