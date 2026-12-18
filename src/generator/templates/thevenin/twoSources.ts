import { networkTemplate } from "./network.ts";

// Two independent sources drive the port, so V_Th and I_N take superposition or a source
// transformation.
export const twoSources = networkTemplate(
  "twoSources",
  {
    easy: [
      ["shuntV", "seriesR", "shuntI"],
      ["shuntV", "seriesR", "shuntR", "seriesV"],
      ["shuntI", "shuntR", "seriesV"],
    ],
    medium: [
      ["shuntV", "seriesR", "shuntI", "seriesR", "shuntR"],
      ["shuntV", "seriesR", "shuntR", "seriesR", "shuntI"],
      ["shuntV", "seriesR", "shuntR", "seriesV", "shuntR"],
    ],
    hard: [
      ["shuntV", "seriesR", "shuntR", "seriesR", "shuntI", "seriesR"],
      ["shuntV", "seriesR", "shuntI", "seriesR", "shuntR", "seriesR"],
      ["shuntI", "shuntR", "seriesR", "shuntR", "seriesV"],
    ],
  },
  {
    easy: [["theveninVoltage"], ["nortonCurrent"]],
    medium: [
      ["theveninVoltage", "theveninResistance"],
      ["nortonCurrent", "theveninResistance"],
    ],
    hard: [
      ["theveninVoltage", "theveninResistance", "nortonCurrent"],
      ["theveninVoltage", "theveninResistance", "maxPower"],
    ],
  },
);
