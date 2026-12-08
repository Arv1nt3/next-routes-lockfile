export function GET(request) {
  return Response.json({ agent: request.headers.get("user-agent") });
}
