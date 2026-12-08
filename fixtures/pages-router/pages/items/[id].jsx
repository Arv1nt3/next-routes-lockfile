export function getStaticPaths() {
  return { fallback: "blocking", paths: [{ params: { id: "1" } }] };
}

export function getStaticProps({ params }) {
  return { props: { id: params.id }, revalidate: 30 };
}

export default function ItemPage({ id }) {
  return <h1>Item {id}</h1>;
}
