// No path of this route is rendered at build time, and its shell is empty.
export default async function LiveItemPage({ params }) {
  const { id } = await params;
  return <h1>Live item {id}</h1>;
}
