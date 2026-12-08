import { Suspense } from "react";

// A boundary above the document leaves nothing to prerender: every route
// under this layout has an empty shell and waits for the request as a whole.
export default function LiveLayout({ children }) {
  return (
    <Suspense fallback={null}>
      <html lang="en">
        <body>{children}</body>
      </html>
    </Suspense>
  );
}
