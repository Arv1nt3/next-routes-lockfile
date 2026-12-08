import { unstable_cache } from "next/cache";

// A revalidation time that is not a whole number of seconds.
const readRate = unstable_cache(async () => 1.08, ["rate"], {
  revalidate: 90.5,
});

export default async function RatesPage() {
  return <h1>{await readRate()}</h1>;
}
