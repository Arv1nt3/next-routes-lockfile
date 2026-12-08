import { connection } from "next/server";

export default async function LivePage() {
  await connection();
  return <h1>Rendered at {Date.now()}</h1>;
}
