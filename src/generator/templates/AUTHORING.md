# Writing a template

A template turns a seeded `Rng` into a circuit drawing and its questions. Read this page and two files. [`dcResistive/seriesParallel.ts`](dcResistive/seriesParallel.ts) is a whole template. [`referenceDraft.ts`](../testing/referenceDraft.ts) shows control marks and a port. Edit files in your own topic folder only.

## The contract

- Export a `Template` from `templates/<topic>/` and add it to the list in that folder's `index.ts`. Set its `topic` to the folder name.
- `build(rng, difficulty)` returns a `Draft`. Take every random choice from `rng`, so that one seed always rebuilds the same problem.
- `generateProblem` calls `build` up to 50 times and keeps the first draft that `answerDraft` accepts. `answerDraft` rejects a draft when `structuralProblems(schematic, questions)` is not empty, when the circuit has no unique solution, or when an answer is outside the bounds in [`generate.ts`](../generate.ts). The bounds are 1 μA to 10 A, 1 mV to 1 kV, 1 μW to 1 kW, and 1 Ω to 10 MΩ.
- [`templates.spice.test.ts`](../templates.spice.test.ts) builds every registered template from seeds 1 to 200 at each difficulty. It fails when fewer than 90% of those drafts are accepted. It also checks every accepted answer against ngspice, so you do not compute answers by hand.
- A new template in a topic changes which template old seeds pick, so the pinned worksheets in `generate.test.ts` fail. New pins must draw every registered template, the new one included. Ask the lead before you change them.

## The grid

- A grid key is `"x,y"` in whole units, and y grows downward. The drawing is the circuit. Wires join points into one node.
- Each part is one horizontal or vertical segment from `a` to `b`. No point may sit in the middle of another segment. A dot marks each point where three or more segments meet.
- Space sections 3 units apart, as `seriesParallel` does. Keep the drawing 10 units wide or less. The figure is 500 px wide, so a wider drawing shrinks. Prefer 3 units tall. Two problems share a page when each fits in half of it (about 270 px tall on A4); a taller problem gets a page of its own, which makes the PDF longer.
- A part may sit on the bottom rail. Its name and value print below the rail, and the figure grows by about 18 px for a resistor or 26 px for a source to keep them clear of the questions. That always fits with one question. With more, the problem can pass the 270 px that fit half an A4 page and move to a page of its own, so check the height that `problemSvg` returns.
- A vertical part in the leftmost column has its name and value on the left. Other vertical parts have them on the right. A horizontal part on the bottom row has them below, and other horizontal parts have them above. Current and voltage marks go on the other side.
- Put `ground` on the bottom rail. Name parts `R1`, `V1`, `I1`, `E1` (a vcvs), `G1` (a vccs), `H1` (a ccvs), or `F1` (a cccs). The digits print as subscripts.
- A current flows from `a` to `b` and is drawn as an arrow from `a` to `b`. A voltage is v(a) − v(b), with + at `a`. Swap `a` and `b` to reverse an arrow or a polarity.

## Control marks

Every dependent source needs exactly one matching entry in `schematic.controlMarks`:

- A cccs or a ccvs matches `{ kind: "current", part: controlPart }`.
- A vcvs or a vccs matches `{ kind: "voltage", part }` when the part's `a` and `b` nodes are the source's `controlA` and `controlB`, in that order.

Several sources can share one mark. A mark that no source matches is an error. Each source prints its gain before the label of its mark, as in 3iₓ or 0.5vₓ. A part carries one current or voltage mark at most, so do not ask about a part that has a control mark.

## Ports

- `theveninVoltage`, `theveninResistance`, `nortonCurrent`, and `maxPower` each take `port: { a, b }`. Both points must be on the drawing, at different nodes. End a short wire stub at each terminal, as `referenceDraft` does. All port questions in one draft use the same port.
- V_Th is v(a) − v(b) with the port open. I_N is the current from a to b through a short across the port. R_Th is V_Th / I_N, and P_max is V_Th² / (4 R_Th).
- `answerDraft` rejects the draft when R_Th ≤ 0, or when I_N is below 1 μA because no independent source drives the port.
- Label the questions `{ main: "V", sub: "Th" }`, `{ main: "R", sub: "Th" }`, `{ main: "I", sub: "N" }`, and `{ main: "P", sub: "max" }`.

## Values that print cleanly

- Use E12 resistor values from 470 Ω to 47 kΩ.
- Use whole volts from 5 V to 24 V, or whole milliamps from 1 mA to 5 mA, for independent sources.
- A gain prints with up to 3 significant figures, no trailing zeros, and no unit. Use 2 to 5 or 0.5 for a vcvs or a cccs, whole hundreds of ohms for a ccvs, and 0.001 S to 0.05 S for a vccs.
- Avoid a gain of 1, which prints as 1iₓ.

## Difficulty

- `easy` asks 1 question about the simplest circuit of the topic. Pick directions that make the answer positive.
- `medium` asks 2 questions.
- `hard` asks 3 questions about a bigger circuit.
