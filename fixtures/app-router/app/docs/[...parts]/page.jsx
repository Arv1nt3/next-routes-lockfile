export default async function DocsPage({ params }) {
  const { parts } = await params;
  return <h1>{parts.join(" / ")}</h1>;
}
