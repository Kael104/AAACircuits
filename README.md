# AAACircuits

A free static site that makes circuit analysis worksheets. Pick topics, a difficulty and 1 to 10 problems, preview them, regenerate any single problem, and download one PDF with the problems and an answer key. The whole worksheet lives in the page address, so a link reopens the same problems.

## Topics

- DC resistive circuits: series-parallel networks, single loops, single node pairs, loaded dividers.
- Nodal and mesh analysis: nodes fed by current and voltage sources, meshes with voltage or current sources.
- Thévenin and Norton equivalents: ladders, two-source networks, maximum power transfer.
- Dependent sources: circuits with a VCVS, VCCS, CCVS or CCCS.

Each topic has easy (one question), medium (two) and hard (three questions on a bigger circuit) problems.

## How answers are checked

Every problem is built from a seed, solved by the linear solver in `src/solver`, and kept only if the circuit has a unique solution and every answer falls in a printable range. The tests compare that solver with ngspice (through `eecircuit-engine`, ngspice compiled to WebAssembly):

- `src/solver/spice.test.ts` runs hand-written circuits and 300 seeded random circuits through both.
- `src/generator/templates.spice.test.ts` builds every template from seeds 1 to 200 at each difficulty and checks every accepted answer against ngspice.

## Running it

Requires Node.js 24.

```sh
npm ci          # install
npm run dev     # local server at http://127.0.0.1:3000
npm test        # unit tests and the ngspice cross-checks
npm run build   # static export to out/
```

`npm run typecheck` runs the TypeScript checker.

## Layout

- `src/app`: the Next.js page, worksheet controls, metadata and icons.
- `src/generator`: seeds, templates, worksheet URLs and the problem model.
- `src/solver`: the circuit solver and its ngspice test helpers.
- `src/render`: schematics and question text as SVG.
- `src/pdf`: page layout and PDF export with jsPDF and svg2pdf.js.

## Adding a template

Read [`src/generator/templates/AUTHORING.md`](src/generator/templates/AUTHORING.md). It covers the template contract, the drawing grid, values that print cleanly and how the ngspice test checks new templates.

## License

MIT, see [LICENSE](LICENSE). Diagrams and PDFs use Noto Sans, licensed under the SIL Open Font License; see [`public/fonts/OFL.txt`](public/fonts/OFL.txt).
