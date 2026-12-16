"use client";
import "./globals.css";

/** The last safety net, for when even the frame around every page fails. */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main className="page narrow">
          <section className="sign">
            <h1 className="wide-type">Foreshop stopped working</h1>
            <p>Nothing you saved is lost. Trying again usually helps.</p>
            <button className="btn solid" onClick={reset}>
              Try again
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
