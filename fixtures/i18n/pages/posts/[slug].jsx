const SLUGS = ["first", "second"];

export function getStaticPaths({ locales }) {
  return {
    fallback: false,
    paths: locales.flatMap((locale) =>
      SLUGS.map((slug) => ({ locale, params: { slug } })),
    ),
  };
}

export function getStaticProps({ params }) {
  return { props: { slug: params.slug } };
}

export default function PostPage({ slug }) {
  return <h1>{slug}</h1>;
}
