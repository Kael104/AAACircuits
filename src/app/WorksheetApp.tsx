"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Difficulty, Topic, WorksheetSpec } from "../generator/model.ts";
import { availableTopics } from "../generator/templates/index.ts";
import { buildWorksheet, newWorksheet, parseWorksheetSpec, randomSeed, worksheetSearch } from "../generator/worksheet.ts";
import type { Paper } from "../pdf/layout.ts";
import { DIFFICULTY_NAMES, TOPIC_NAMES } from "../render/names.ts";
import { problemSvg } from "../render/problemSvg.ts";

type Settings = Parameters<typeof newWorksheet>[0];
type Download = { state: "idle" } | { state: "working" } | { state: "done" } | { state: "failed"; message: string };

const DOWNLOAD_STATUS: Record<Download["state"], string> = {
  idle: "",
  working: "Preparing PDF…",
  done: "PDF downloaded.",
  failed: "",
};

const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
const COUNTS = Array.from({ length: 10 }, (_, i) => i + 1);
const PAPERS: readonly { paper: Paper; name: string }[] = [
  { paper: "a4", name: "A4" },
  { paper: "letter", name: "US Letter" },
];

const [firstTopic, ...otherTopics] = availableTopics;
if (firstTopic === undefined) throw new Error("no topic has a template");
const DEFAULT_SETTINGS: Settings = { difficulty: "medium", topics: [firstTopic, ...otherTopics], count: 6 };

// The URL is the worksheet's only state. Next.js syncs useSearchParams with the History API,
// so this re-renders without a navigation or a scroll jump.
function showWorksheet(spec: WorksheetSpec, history: "push" | "replace"): void {
  const url = `?${worksheetSearch(spec)}`;
  if (history === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

export function WorksheetApp() {
  const searchParams = useSearchParams();
  const spec = useMemo(() => parseWorksheetSpec(searchParams), [searchParams]);
  useEffect(() => {
    if (spec === null) showWorksheet(newWorksheet(DEFAULT_SETTINGS), "replace");
  }, [spec]);
  return spec === null ? <p className="status">Loading worksheet…</p> : <Worksheet spec={spec} />;
}

function Worksheet({ spec }: { spec: WorksheetSpec }) {
  const [paper, setPaper] = useState<Paper>("a4");
  const [download, setDownload] = useState<Download>({ state: "idle" });
  const svgs = useMemo(() => buildWorksheet(spec).map((problem, i) => problemSvg(problem, { number: i + 1 }).svg), [spec]);
  const working = download.state === "working";

  const remake = (change: Partial<Settings>) =>
    showWorksheet(newWorksheet({ difficulty: spec.difficulty, topics: spec.topics, count: spec.seeds.length, ...change }), "push");

  const toggleTopic = (topic: Topic) => {
    const [first, ...rest] = availableTopics.filter((t) => (t === topic) !== spec.topics.includes(t));
    if (first !== undefined) remake({ topics: [first, ...rest] });
  };

  const regenerate = (index: number) => showWorksheet({ ...spec, seeds: spec.seeds.with(index, randomSeed()) }, "push");

  const downloadPdf = async () => {
    if (working) return;
    setDownload({ state: "working" });
    try {
      const { downloadWorksheetPdf } = await import("../pdf/exportPdf.ts");
      const url = `${window.location.origin}${window.location.pathname}?${worksheetSearch(spec)}`;
      await downloadWorksheetPdf({ spec, url, paper });
      setDownload({ state: "done" });
    } catch (error) {
      setDownload({ state: "failed", message: error instanceof Error ? error.message : String(error) });
    }
  };

  return (
    <div className="app">
      <aside className="panel" aria-label="Worksheet settings">
        <section className="group">
          <fieldset aria-describedby="topics-hint">
            <legend>Topics</legend>
            <p id="topics-hint" className="hint">
              Choose at least one.
            </p>
            {availableTopics.map((topic) => {
              const checked = spec.topics.includes(topic);
              const locked = checked && spec.topics.length === 1;
              return (
                <label key={topic} title={locked ? "At least one topic must stay selected" : undefined}>
                  <input type="checkbox" checked={checked} disabled={locked} onChange={() => toggleTopic(topic)} />
                  {TOPIC_NAMES[topic]}
                </label>
              );
            })}
          </fieldset>
          <fieldset>
            <legend>Difficulty</legend>
            <div className="row">
              {DIFFICULTIES.map((difficulty) => (
                <label key={difficulty}>
                  <input
                    type="radio"
                    name="difficulty"
                    checked={spec.difficulty === difficulty}
                    onChange={() => remake({ difficulty })}
                  />
                  {DIFFICULTY_NAMES[difficulty]}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="row">
            <span className="name">Problems</span>
            <select value={spec.seeds.length} onChange={(event) => remake({ count: Number(event.target.value) })}>
              {COUNTS.map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => remake({})}>
            New worksheet
          </button>
        </section>
        <section className="group">
          <fieldset>
            <legend>Paper</legend>
            <div className="row">
              {PAPERS.map((option) => (
                <label key={option.paper}>
                  <input type="radio" name="paper" checked={paper === option.paper} onChange={() => setPaper(option.paper)} />
                  {option.name}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="button" className="primary" aria-disabled={working} onClick={() => void downloadPdf()}>
            {working ? "Preparing PDF…" : "Download PDF"}
          </button>
          <p className="visually-hidden" role="status">
            {DOWNLOAD_STATUS[download.state]}
          </p>
          {download.state === "failed" && (
            <p className="error" role="alert">
              Could not make the PDF: {download.message}. Please try again.
            </p>
          )}
        </section>
      </aside>
      <ol className="problems" aria-label="Problems">
        {svgs.map((svg, i) => (
          <li key={i} className="problem">
            <figure key={spec.seeds[i]} className="figure" aria-label={`Problem ${i + 1}`} dangerouslySetInnerHTML={{ __html: svg }} />
            <button type="button" aria-label={`Regenerate problem ${i + 1}`} onClick={() => regenerate(i)}>
              Regenerate
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
