import type { Template, Topic } from "../model.ts";
import { dcResistive } from "./dcResistive/index.ts";
import { dependentSources } from "./dependentSources/index.ts";
import { nodalMesh } from "./nodalMesh/index.ts";
import { thevenin } from "./thevenin/index.ts";

export const templatesByTopic: Record<Topic, readonly Template[]> = { dcResistive, nodalMesh, thevenin, dependentSources };

export const availableTopics: readonly Topic[] = [
  ...new Set(Object.values(templatesByTopic).flatMap((templates) => templates.map((t) => t.topic))),
];
