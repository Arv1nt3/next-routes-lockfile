export function getStaticProps({ locale }) {
  return { props: { locale }, revalidate: 60 };
}

export default function NewsPage({ locale }) {
  return <h1>News, in {locale}</h1>;
}
