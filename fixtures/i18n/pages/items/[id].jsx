import { useRouter } from "next/router";

export function getStaticPaths({ locales }) {
  return {
    fallback: true,
    paths: locales.map((locale) => ({ locale, params: { id: "1" } })),
  };
}

export function getStaticProps({ params }) {
  return { props: { id: params.id } };
}

export default function ItemPage({ id }) {
  const router = useRouter();
  return <h1>{router.isFallback ? "Loading" : `Item ${id}`}</h1>;
}
