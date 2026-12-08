// Its copy for the locale `fr` has the name of the page in `pages/fr`.
export function getServerSideProps({ locale }) {
  return { props: { locale } };
}

export default function ArchivePage({ locale }) {
  return <h1>The whole archive, in {locale}</h1>;
}
