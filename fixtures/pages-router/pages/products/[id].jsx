import { useRouter } from "next/router";

export function getStaticPaths() {
  return {
    fallback: true,
    paths: [{ params: { id: "1" } }, { params: { id: "2" } }],
  };
}

export function getStaticProps({ params }) {
  return { props: { id: params.id }, revalidate: 60 };
}

export default function ProductPage({ id }) {
  const router = useRouter();
  return <h1>{router.isFallback ? "Loading" : `Product ${id}`}</h1>;
}
