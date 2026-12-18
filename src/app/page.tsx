import { Suspense } from "react";
import { WorksheetApp } from "./WorksheetApp.tsx";

export default function Home() {
  return (
    <div className="page">
      <header className="masthead">
        <h1>AAACircuits</h1>
        <p className="tagline">Circuit analysis worksheets with answer keys, free to print.</p>
        <p className="how">
          Pick topics and a difficulty, regenerate any problem you want to swap, then download a PDF with an answer key. The
          page address saves the worksheet, so you can bookmark or share it.
        </p>
      </header>
      <main>
        <Suspense fallback={<p className="status">Loading worksheet…</p>}>
          <WorksheetApp />
        </Suspense>
      </main>
      <footer className="colophon">
        <p>
          Free and open source (MIT). <a href="https://github.com/Kael104/AAACircuits">Source on GitHub</a>.
        </p>
        <p>
          Diagrams and PDFs are set in Noto Sans, licensed under the <a href="/fonts/OFL.txt">SIL Open Font License</a>.
        </p>
      </footer>
    </div>
  );
}
