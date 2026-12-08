export const dynamic = "force-static";

// A route handler may be named like the payload of a page.
export function GET() {
  return Response.json({ items: [] });
}
