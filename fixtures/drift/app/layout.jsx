import { cookies } from "next/headers";

// Reading a cookie here is what turned every page below from static to
// dynamic. The lockfile of this fixture still records the pages as they were.
export default async function RootLayout({ children }) {
  const store = await cookies();
  return (
    <html lang={store.get("locale")?.value ?? "en"}>
      <body>{children}</body>
    </html>
  );
}
