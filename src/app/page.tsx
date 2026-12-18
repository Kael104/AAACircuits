import { Suspense } from "react";
import { WorksheetApp } from "./WorksheetApp.tsx";

export default function Home() {
  return (
    <main>
      <header className="intro">
        <h1>AAACircuits</h1>
        <p>Circuit analysis practice. Pick a topic and difficulty, preview the problems, then download a PDF with an answer key.</p>
      </header>
      <Suspense fallback={<p className="status">Loading worksheet…</p>}>
        <WorksheetApp />
      </Suspense>
    </main>
  );
}
