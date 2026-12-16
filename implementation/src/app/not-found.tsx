// A path outside every language (the middleware sends the rest to one): the plain page, with a link home.
export default function RootNotFound() {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', textAlign: 'center', padding: '6rem 1rem' }}>
        <h1>404</h1>
        <p>
          <a href="/">Home</a>
        </p>
      </body>
    </html>
  );
}
