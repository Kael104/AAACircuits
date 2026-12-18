import { networkTemplate } from "./network.ts";

// A current source behind shunt and series resistors. A resistor in series with the source, as
// in ["shuntI", "seriesR", ...], carries the source current whatever its value, so it changes
// neither I_N nor R_Th.
export const nortonLadder = networkTemplate(
  "nortonLadder",
  {
    easy: [["shuntI", "shuntR", "seriesR"]],
    medium: [
      ["shuntI", "shuntR", "seriesR", "shuntR"],
      ["shuntI", "seriesR", "shuntR", "seriesR"],
    ],
    hard: [
      ["shuntI", "shuntR", "seriesR", "shuntR", "seriesR"],
      ["shuntI", "seriesR", "shuntR", "seriesR", "shuntR"],
    ],
  },
  {
    easy: [["nortonCurrent"], ["theveninResistance"]],
    medium: [["nortonCurrent", "theveninResistance"]],
    hard: [
      ["nortonCurrent", "theveninResistance", "theveninVoltage"],
      ["nortonCurrent", "theveninResistance", "maxPower"],
    ],
  },
);
