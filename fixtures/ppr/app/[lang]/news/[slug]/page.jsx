import { Suspense } from "react";

// Only the language is known at build time, so the build renders a shell per
// language and no complete path.
export function generateStaticParams() {
  return [{ lang: "en" }, { lang: "fr" }];
}

async function Story({ params }) {
  const { lang, slug } = await params;
  return (
    <h1>
      {slug}, in {lang}
    </h1>
  );
}

export default function NewsPage({ params }) {
  return (
    <Suspense fallback={<h1>News</h1>}>
      <Story params={params} />
    </Suspense>
  );
}
