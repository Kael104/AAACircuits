import type { Simulation } from "eecircuit-engine";
import { GROUND } from "../circuit.ts";
import type { Circuit, NodeId, Part, PartId } from "../circuit.ts";

// Part k sits behind a 0 V sensor `vs<k>` from its `a` node to an inner node `s<k>`, so ngspice
// reports every part's a→b current as i(vs<k>) and F/H elements can be controlled by it.
export type Netlist = {
  title: string;
  text: string;
  voltageVector: ReadonlyMap<NodeId, string>;
  currentVector: ReadonlyMap<PartId, string>;
};

export function toNetlist(circuit: Circuit, title: string): Netlist {
  const { parts } = circuit;
  const spiceNode = new Map<NodeId, string>([[GROUND, "0"]]);
  const nodeOf = (node: NodeId): string => {
    const known = spiceNode.get(node);
    if (known !== undefined) return known;
    const name = `n${spiceNode.size}`;
    spiceNode.set(node, name);
    return name;
  };
  const sensor = new Map(parts.map((p, k) => [p.id, `vs${k}`]));
  const sensorOf = (id: PartId): string => {
    const name = sensor.get(id);
    if (name === undefined) throw new Error(`no part ${id}`);
    return name;
  };

  const element = (part: Part, k: number): string => {
    const terminals = `s${k} ${nodeOf(part.b)}`;
    switch (part.kind) {
      case "resistor":
        return `r${k} ${terminals} ${part.ohms}`;
      case "voltageSource":
        return `v${k} ${terminals} dc ${part.volts}`;
      case "currentSource":
        return `i${k} ${terminals} dc ${part.amps}`;
      case "vcvs":
        return `e${k} ${terminals} ${nodeOf(part.controlA)} ${nodeOf(part.controlB)} ${part.gain}`;
      case "vccs":
        return `g${k} ${terminals} ${nodeOf(part.controlA)} ${nodeOf(part.controlB)} ${part.gain}`;
      case "ccvs":
        return `h${k} ${terminals} ${sensorOf(part.controlPart)} ${part.gain}`;
      case "cccs":
        return `f${k} ${terminals} ${sensorOf(part.controlPart)} ${part.gain}`;
      default: {
        const _exhaustive: never = part;
        return _exhaustive;
      }
    }
  };
  const lines = parts.flatMap((part, k) => [`${sensorOf(part.id)} ${nodeOf(part.a)} s${k} dc 0`, element(part, k)]);

  return {
    title,
    text: [title, ...lines, ".op", ".end", ""].join("\n"),
    voltageVector: new Map([...spiceNode].filter(([node]) => node !== GROUND).map(([node, name]) => [node, `v(${name})`])),
    currentVector: new Map([...sensor].map(([id, name]) => [id, `i(${name})`])),
  };
}

export type SpiceSolution = { voltages: ReadonlyMap<NodeId, number>; currents: ReadonlyMap<PartId, number> };

// A failed ngspice run hands back the previous run's vectors, so the title must match, and
// ngspice must print nothing: any warning means it fell back from a direct solve.
export async function runSpice(sim: Simulation, netlist: Netlist): Promise<SpiceSolution> {
  sim.setNetList(netlist.text);
  const result = await sim.runSim();
  const complaints = sim.getError().filter((line) => line.trim() !== "");
  if (complaints.length > 0) throw new Error(`ngspice complained:\n${complaints.join("\n")}`);
  // ngspice lowercases the echoed title, except titles starting with a command word such as "load".
  if (!result.header.toLowerCase().startsWith(`title: ${netlist.title.toLowerCase()}\n`)) throw new Error(`stale ngspice result:\n${result.header}`);
  if (result.dataType !== "real") throw new Error(`expected real .op data, got ${result.dataType}`);

  const vectors = new Map(result.data.map((d) => [d.name.toLowerCase(), d.values[0]]));
  const read = (vector: string): number => {
    const value = vectors.get(vector);
    if (value === undefined) throw new Error(`ngspice returned no ${vector}`);
    return value;
  };
  return {
    voltages: new Map([...netlist.voltageVector].map(([node, vector]) => [node, read(vector)])),
    currents: new Map([...netlist.currentVector].map(([id, vector]) => [id, read(vector)])),
  };
}
