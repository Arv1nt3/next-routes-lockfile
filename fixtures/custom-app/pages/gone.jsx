// Not found at build time, and looked for again every 30 seconds.
export function getStaticProps() {
  return { notFound: true, revalidate: 30 };
}

export default function GonePage() {
  return <h1>Gone</h1>;
}
