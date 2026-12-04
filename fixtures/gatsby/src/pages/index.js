import * as React from 'react';

export default function IndexPage() {
  return (
    <main>
      <h1>Market Letter</h1>
      <p>One short email every Friday with what is in season.</p>
      <form method="post" action="/api/subscribe">
        <input type="email" name="email" placeholder="you@example.com" required />
        <button type="submit">Subscribe</button>
      </form>
    </main>
  );
}

export const Head = () => <title>Market Letter</title>;
