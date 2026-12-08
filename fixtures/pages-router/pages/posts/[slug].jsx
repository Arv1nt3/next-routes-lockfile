export function getStaticPaths() {
  return {
    fallback: false,
    paths: [{ params: { slug: "first" } }, { params: { slug: "second" } }],
  };
}

export function getStaticProps({ params }) {
  return { props: { slug: params.slug } };
}

export default function PostPage({ slug }) {
  return <h1>{slug}</h1>;
}
