// The folder is named like a locale, and the page is not a copy of another.
export function getServerSideProps({ locale, req }) {
  return { props: { agent: req.headers["user-agent"] ?? "unknown", locale } };
}

export default function OffersPage({ agent, locale }) {
  return (
    <h1>
      Offers for {agent}, in {locale}
    </h1>
  );
}
