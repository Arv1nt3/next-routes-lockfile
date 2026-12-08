// With `getInitialProps` here Next.js prerenders no 404 page, so a page that
// answers "not found" at build time has nothing to serve in its place.
export default function App({ Component, pageProps }) {
  return <Component {...pageProps} />;
}

App.getInitialProps = () => ({ pageProps: {} });
