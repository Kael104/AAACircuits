import type { Template } from "../../model.ts";
import { cccs } from "./cccs.ts";
import { ccvs } from "./ccvs.ts";
import { vccs } from "./vccs.ts";
import { vcvs } from "./vcvs.ts";

export const dependentSources: readonly Template[] = [vcvs, vccs, ccvs, cccs];
