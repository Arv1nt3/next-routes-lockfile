export function getServerSideProps({ locale, req }) {
  return { props: { agent: req.headers["user-agent"] ?? "unknown", locale } };
}

export default function ProfilePage({ agent, locale }) {
  return (
    <h1>
      {agent}, in {locale}
    </h1>
  );
}
