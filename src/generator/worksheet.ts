import { generateProblem } from "./generate.ts";
import type { Difficulty, Problem, Seed, Topic, WorksheetSpec } from "./model.ts";
import { availableTopics } from "./templates/index.ts";

const MAX_PROBLEMS = 10;
const MAX_SEED = 0xffffffff;
const SEPARATOR = ".";

const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
const DIFFICULTY_CODES: Record<Difficulty, string> = { easy: "e", medium: "m", hard: "h" };

// v=1&d=m&t=dcResistive&s=1z141z3.a.ks: version, difficulty code, topics and base-36 seeds, each list joined by ".".
export function worksheetSearch(spec: WorksheetSpec): string {
  return new URLSearchParams({
    v: String(spec.version),
    d: DIFFICULTY_CODES[spec.difficulty],
    t: spec.topics.join(SEPARATOR),
    s: spec.seeds.map((seed) => seed.toString(36)).join(SEPARATOR),
  }).toString();
}

function parseDifficulty(code: string): Difficulty | null {
  return DIFFICULTIES.find((d) => DIFFICULTY_CODES[d] === code) ?? null;
}

function parseTopics(text: string): readonly [Topic, ...Topic[]] | null {
  const names = text.split(SEPARATOR);
  const topics = names.flatMap((name) => availableTopics.filter((t) => t === name));
  const [first, ...rest] = topics;
  if (first === undefined || topics.length !== names.length || new Set(topics).size !== topics.length) return null;
  return [first, ...rest];
}

// Only the canonical spelling is accepted: lowercase base 36, no leading zeros, at most 2^32 − 1.
function parseSeed(text: string): Seed | null {
  if (!/^[0-9a-z]{1,7}$/.test(text)) return null;
  const seed = parseInt(text, 36);
  return seed <= MAX_SEED && seed.toString(36) === text ? seed : null;
}

function parseSeeds(text: string): Seed[] | null {
  const parts = text.split(SEPARATOR);
  const seeds = parts.flatMap((part) => parseSeed(part) ?? []);
  return seeds.length === parts.length && seeds.length <= MAX_PROBLEMS ? seeds : null;
}

export function parseWorksheetSpec(params: URLSearchParams): WorksheetSpec | null {
  if (params.get("v") !== "1") return null;
  const difficulty = parseDifficulty(params.get("d") ?? "");
  const topics = parseTopics(params.get("t") ?? "");
  const seeds = parseSeeds(params.get("s") ?? "");
  if (difficulty === null || topics === null || seeds === null) return null;
  return { version: 1, difficulty, topics, seeds };
}

export function buildWorksheet(spec: WorksheetSpec): Problem[] {
  return spec.seeds.map((seed, i) => {
    const topic = spec.topics[i % spec.topics.length] ?? spec.topics[0];
    const problem = generateProblem({ topic, seed, difficulty: spec.difficulty });
    if (problem === null) throw new Error(`no ${spec.difficulty} ${topic} problem for seed ${seed}`);
    return problem;
  });
}

export function randomSeed(): Seed {
  const [seed = 0] = crypto.getRandomValues(new Uint32Array(1));
  return seed;
}

export function newWorksheet({
  difficulty,
  topics,
  count,
}: {
  difficulty: Difficulty;
  topics: readonly [Topic, ...Topic[]];
  count: number;
}): WorksheetSpec {
  return { version: 1, difficulty, topics, seeds: Array.from({ length: count }, () => randomSeed()) };
}
