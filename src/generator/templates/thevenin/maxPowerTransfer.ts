import { networkTemplate } from "./network.ts";

// The load that draws the most power from a network equals R_Th and absorbs P_max.
export const maxPowerTransfer = networkTemplate(
  "maxPowerTransfer",
  {
    easy: [
      ["shuntV", "seriesR"],
      ["shuntV", "seriesR", "shuntR"],
      ["shuntI", "shuntR"],
    ],
    medium: [
      ["shuntV", "seriesR", "shuntR", "seriesR"],
      ["shuntV", "seriesR", "shuntR", "shuntR"],
      ["shuntI", "shuntR", "seriesR", "shuntR"],
    ],
    hard: [
      ["shuntV", "seriesR", "shuntR", "seriesR", "shuntR"],
      ["shuntV", "seriesR", "shuntI", "seriesR", "shuntR"],
      ["shuntI", "shuntR", "seriesR", "shuntR", "seriesR"],
    ],
  },
  {
    easy: [["maxPower"]],
    medium: [["theveninResistance", "maxPower"]],
    hard: [
      ["theveninVoltage", "theveninResistance", "maxPower"],
      ["nortonCurrent", "theveninResistance", "maxPower"],
    ],
  },
);
