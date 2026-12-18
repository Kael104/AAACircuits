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
type Download = { state: "idle" } | { state: "working" } | { state: "failed"; message: string };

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

  const remake = (change: Partial<Settings>) =>
    showWorksheet(newWorksheet({ difficulty: spec.difficulty, topics: spec.topics, count: spec.seeds.length, ...change }), "push");

  const toggleTopic = (topic: Topic) => {
    const [first, ...rest] = availableTopics.filter((t) => (t === topic) !== spec.topics.includes(t));
    if (first !== undefined) remake({ topics: [first, ...rest] });
  };

  const regenerate = (index: number) => showWorksheet({ ...spec, seeds: spec.seeds.with(index, randomSeed()) }, "push");

  const downloadPdf = async () => {
    setDownload({ state: "working" });
    try {
      const { downloadWorksheetPdf } = await import("../pdf/exportPdf.ts");
      const url = `${window.location.origin}${window.location.pathname}?${worksheetSearch(spec)}`;
      await downloadWorksheetPdf({ spec, url, paper });
      setDownload({ state: "idle" });
    } catch (error) {
      setDownload({ state: "failed", message: error instanceof Error ? error.message : String(error) });
    }
  };

  return (
    <div className="app">
      <aside className="panel">
        <section className="group">
          <fieldset>
            <legend>Topics</legend>
            {availableTopics.map((topic) => {
              const checked = spec.topics.includes(topic);
              return (
                <label key={topic}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={checked && spec.topics.length === 1}
                    onChange={() => toggleTopic(topic)}
                  />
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
          <button type="button" className="primary" disabled={download.state === "working"} onClick={() => void downloadPdf()}>
            {download.state === "working" ? "Preparing PDF…" : "Download PDF"}
          </button>
          {download.state === "failed" && (
            <p className="error" role="alert">
              Could not make the PDF: {download.message}
            </p>
          )}
        </section>
      </aside>
      <ol className="problems">
        {svgs.map((svg, i) => (
          <li key={i} className="problem">
            <div className="figure" dangerouslySetInnerHTML={{ __html: svg }} />
            <button type="button" aria-label={`Regenerate problem ${i + 1}`} onClick={() => regenerate(i)}>
              Regenerate
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
