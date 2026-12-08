export function getStaticPaths() {
  return {
    fallback: "blocking",
    paths: [{ params: { id: "1" } }, { params: { id: "2" } }],
  };
}

// The second item is not found at build time.
export function getStaticProps({ params }) {
  return params.id === "2"
    ? { notFound: true, revalidate: 45 }
    : { props: { id: params.id }, revalidate: 45 };
}

export default function ItemPage({ id }) {
  return <h1>Item {id}</h1>;
}
