import type { Template, Topic } from "../model.ts";
import { seriesParallel } from "./seriesParallel.ts";

export const templatesByTopic: Record<Topic, readonly Template[]> = {
  dcResistive: [seriesParallel],
  nodalMesh: [],
  thevenin: [],
  dependentSources: [],
};

export const availableTopics: readonly Topic[] = [
  ...new Set(Object.values(templatesByTopic).flatMap((templates) => templates.map((t) => t.topic))),
];
