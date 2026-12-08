export function getServerSideProps({ req }) {
  return { props: { agent: req.headers["user-agent"] ?? "unknown" } };
}

export default function HomePage({ agent }) {
  return <h1>Home, seen by {agent}</h1>;
}
