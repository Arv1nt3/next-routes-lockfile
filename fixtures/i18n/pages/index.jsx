export function getStaticProps({ locale }) {
  return { props: { locale } };
}

export default function HomePage({ locale }) {
  return <h1>Home in {locale}</h1>;
}
