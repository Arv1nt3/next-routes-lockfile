export function getStaticProps({ locale }) {
  return { props: { locale }, revalidate: 45 };
}

export default function ArchivePage({ locale }) {
  return <h1>Archive, in {locale}</h1>;
}
