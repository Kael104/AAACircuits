import { networkTemplate } from "./network.ts";

// A voltage source behind series and shunt resistors.
export const theveninLadder = networkTemplate(
  "theveninLadder",
  {
    easy: [
      ["shuntV", "seriesR", "shuntR"],
      ["shuntV", "seriesR", "shuntR", "seriesR"],
    ],
    medium: [
      ["shuntV", "seriesR", "shuntR", "seriesR"],
      ["shuntV", "seriesR", "shuntR", "shuntR"],
      ["shuntV", "seriesR", "shuntR", "seriesR", "shuntR"],
    ],
    hard: [
      ["shuntV", "seriesR", "shuntR", "seriesR", "shuntR"],
      ["shuntV", "seriesR", "shuntR", "shuntR", "seriesR"],
      ["shuntV", "seriesR", "shuntR", "seriesR", "shuntR", "seriesR"],
    ],
  },
  {
    easy: [["theveninVoltage"], ["theveninResistance"]],
    medium: [["theveninVoltage", "theveninResistance"]],
    hard: [
      ["theveninVoltage", "theveninResistance", "nortonCurrent"],
      ["theveninVoltage", "theveninResistance", "maxPower"],
    ],
  },
);
