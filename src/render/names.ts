import type { Difficulty, Topic, WorksheetSpec } from "../generator/model.ts";

export const TOPIC_NAMES: Record<Topic, string> = {
  dcResistive: "DC resistive circuits",
  nodalMesh: "Nodal and mesh analysis",
  thevenin: "Thévenin and Norton equivalents",
  dependentSources: "Dependent sources",
};

export const DIFFICULTY_NAMES: Record<Difficulty, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

// "AAACircuits · DC resistive circuits · Medium"
export function worksheetTitle(spec: WorksheetSpec): string {
  const topics = spec.topics.map((topic) => TOPIC_NAMES[topic]).join(", ");
  return ["AAACircuits", topics, DIFFICULTY_NAMES[spec.difficulty]].join(" · ");
}
