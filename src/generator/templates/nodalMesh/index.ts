import type { Template } from "../../model.ts";
import { meshVoltageSources } from "./meshVoltageSources.ts";
import { nodalCurrentSources } from "./nodalCurrentSources.ts";
import { nodalVoltageSources } from "./nodalVoltageSources.ts";

export const nodalMesh: readonly Template[] = [nodalCurrentSources, nodalVoltageSources, meshVoltageSources];
