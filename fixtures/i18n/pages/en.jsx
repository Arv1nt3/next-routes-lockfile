// The page is named like a locale: the copy of the home page for that locale
// has the same name.
export function getServerSideProps({ locale }) {
  return { props: { locale } };
}

export default function EnglishPage({ locale }) {
  return <h1>About English, in {locale}</h1>;
}
