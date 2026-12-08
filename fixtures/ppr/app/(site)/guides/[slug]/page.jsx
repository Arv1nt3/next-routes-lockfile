import { Suspense } from "react";

export function generateStaticParams() {
  return [{ slug: "install" }, { slug: "upgrade" }];
}

async function Guide({ params }) {
  const { slug } = await params;
  return <h1>{slug}</h1>;
}

export default function GuidePage({ params }) {
  return (
    <Suspense fallback={<h1>Guide</h1>}>
      <Guide params={params} />
    </Suspense>
  );
}
