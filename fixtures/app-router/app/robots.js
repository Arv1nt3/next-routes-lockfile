// A metadata file that is rendered once, at build time.
export default function robots() {
  return { rules: { allow: "/", userAgent: "*" } };
}
