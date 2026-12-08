// A metadata file that is rendered again every hour. Next.js hands it to an
// adapter as a plain file, so its interval comes from the prerender manifest.
export const revalidate = 3600;

export default function sitemap() {
  return [{ url: "https://example.com/" }];
}
