export function getStaticProps() {
  return { props: { headline: "Launch" }, revalidate: 120 };
}

export default function NewsPage({ headline }) {
  return <h1>{headline}</h1>;
}
