import type { Template } from "../../model.ts";
import { nortonLadder } from "./nortonLadder.ts";
import { theveninLadder } from "./theveninLadder.ts";

export const thevenin: readonly Template[] = [theveninLadder, nortonLadder];
