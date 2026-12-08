export function getStaticProps({ locale }) {
  return { props: { locale } };
}

export default function AboutPage({ locale }) {
  return <h1>About, in {locale}</h1>;
}
