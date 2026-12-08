export function getStaticProps() {
  return { props: { title: "Docs" }, revalidate: 300 };
}

export default function HomePage({ title }) {
  return <h1>{title}</h1>;
}
