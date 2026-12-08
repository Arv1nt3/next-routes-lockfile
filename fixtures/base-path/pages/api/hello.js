export default function handler(request, response) {
  response.status(200).json({ hello: request.query.name ?? "world" });
}
