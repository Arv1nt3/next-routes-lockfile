export const config = { runtime: "experimental-edge" };

export function getServerSideProps() {
  return { props: { runtime: "edge" } };
}

export default function EdgePage({ runtime }) {
  return <h1>Rendered on the {runtime} runtime</h1>;
}
