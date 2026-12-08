export function getServerSideProps({ req }) {
  return { props: { agent: req.headers["user-agent"] ?? "unknown" } };
}

export default function ProfilePage({ agent }) {
  return <h1>{agent}</h1>;
}
