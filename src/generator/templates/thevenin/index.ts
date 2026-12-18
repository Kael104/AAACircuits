import type { Template } from "../../model.ts";
import { maxPowerTransfer } from "./maxPowerTransfer.ts";
import { nortonLadder } from "./nortonLadder.ts";
import { theveninLadder } from "./theveninLadder.ts";
import { twoSources } from "./twoSources.ts";

export const thevenin: readonly Template[] = [theveninLadder, nortonLadder, twoSources, maxPowerTransfer];
