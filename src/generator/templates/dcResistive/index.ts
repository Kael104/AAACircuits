import type { Template } from "../../model.ts";
import { dividerWithLoad } from "./dividerWithLoad.ts";
import { seriesParallel } from "./seriesParallel.ts";
import { singleLoop } from "./singleLoop.ts";
import { singleNodePair } from "./singleNodePair.ts";

export const dcResistive: readonly Template[] = [seriesParallel, singleLoop, singleNodePair, dividerWithLoad];
