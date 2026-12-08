export function getStaticProps() {
  return { props: { team: "Docs" } };
}

export default function AboutPage({ team }) {
  return <h1>About {team}</h1>;
}
