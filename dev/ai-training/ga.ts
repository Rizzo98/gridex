import { AI_CONFIG } from "../../src/config.ts";
import type { EvalWeights } from "../../src/ai.ts";
import type { GameState, PlayerId, TokenType } from "../../src/types.ts";

/** Small deterministic PRNG used for games, evolution and tests. */
export type Rng = () => number;

export type GeneScope = "position" | "tokenInHand" | "tokenActive" | "tokenConsumed";

export interface GeneField {
  id: string;
  label: string;
  scope: GeneScope;
  token: TokenType | null;
  baseline: number;
}

const BASELINE_WEIGHTS = AI_CONFIG.weights;
const TOKEN_ORDER: readonly TokenType[] = ["charge", "attack", "split", "empower"];
const TOKEN_LABELS: Record<TokenType, string> = {
  charge: "Charge",
  attack: "Attack",
  split: "Split",
  empower: "Empower",
};

function tokenFields(scope: Exclude<GeneScope, "position">): GeneField[] {
  return TOKEN_ORDER.map((token) => ({
    id: `${scope}.${token}`,
    label: TOKEN_LABELS[token],
    scope,
    token,
    baseline: BASELINE_WEIGHTS[scope][token],
  }));
}

/**
 * The 21 evaluation weights, in the order of the genome. Each gene is a
 * multiplier of that weight's default in AI_CONFIG.weights: 1 means the
 * current value, 2 doubles it, 0.5 halves it. Multipliers avoid runaway scale
 * drift because the evaluation is only meaningful up to a common factor.
 */
export const GENE_FIELDS: readonly GeneField[] = [
  { id: "charge", label: "Pawn charge", scope: "position", token: null, baseline: BASELINE_WEIGHTS.charge },
  { id: "pawn", label: "Pawn presence", scope: "position", token: null, baseline: BASELINE_WEIGHTS.pawn },
  { id: "advancement", label: "Advancement", scope: "position", token: null, baseline: BASELINE_WEIGHTS.advancement },
  { id: "centerColumn", label: "Central columns", scope: "position", token: null, baseline: BASELINE_WEIGHTS.centerColumn },
  { id: "score", label: "Score", scope: "position", token: null, baseline: BASELINE_WEIGHTS.score },
  { id: "zoneControl", label: "Zone control", scope: "position", token: null, baseline: BASELINE_WEIGHTS.zoneControl },
  { id: "zoneCharge", label: "Zone charges", scope: "position", token: null, baseline: BASELINE_WEIGHTS.zoneCharge },
  { id: "empowerPower", label: "Empower power", scope: "position", token: null, baseline: BASELINE_WEIGHTS.empowerPower },
  { id: "tokenAligned", label: "Aligned token", scope: "position", token: null, baseline: BASELINE_WEIGHTS.tokenAligned },
  ...tokenFields("tokenInHand"),
  ...tokenFields("tokenActive"),
  ...tokenFields("tokenConsumed"),
];

export const GENE_COUNT = GENE_FIELDS.length;
/** Multiplier bounds. A zero weight is approximated by 0.01 rather than forcing log mutations to zero. */
export const GENE_MIN = 0.01;
export const GENE_MAX = 4;
/** Wider spread for the first, random generation (log-space standard deviation). */
export const INITIAL_GENE_SIGMA = 0.6;

export function clampGene(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(GENE_MAX, Math.max(GENE_MIN, value));
}

export function baselineGenome(): number[] {
  return GENE_FIELDS.map(() => 1);
}

function scalarWeight(weights: EvalWeights, id: string): number {
  switch (id) {
    case "charge":
      return weights.charge;
    case "pawn":
      return weights.pawn;
    case "advancement":
      return weights.advancement;
    case "centerColumn":
      return weights.centerColumn;
    case "score":
      return weights.score;
    case "zoneControl":
      return weights.zoneControl;
    case "zoneCharge":
      return weights.zoneCharge;
    case "empowerPower":
      return weights.empowerPower;
    case "tokenAligned":
      return weights.tokenAligned;
    default:
      return 0;
  }
}

function readField(weights: EvalWeights, field: GeneField): number {
  if (field.scope === "position") return scalarWeight(weights, field.id);
  if (field.token === null) return 0;
  return weights[field.scope][field.token];
}

/** Turn a multiplier genome into the actual EvalWeights object used by search. */
export function decodeGenome(genome: readonly number[]): EvalWeights {
  const weights: EvalWeights = {
    charge: 0,
    pawn: 0,
    advancement: 0,
    centerColumn: 0,
    score: 0,
    zoneControl: 0,
    zoneCharge: 0,
    empowerPower: 0,
    tokenInHand: { charge: 0, attack: 0, split: 0, empower: 0 },
    tokenActive: { charge: 0, attack: 0, split: 0, empower: 0 },
    tokenConsumed: { charge: 0, attack: 0, split: 0, empower: 0 },
    tokenAligned: 0,
  };

  for (let index = 0; index < GENE_FIELDS.length; index += 1) {
    const field = GENE_FIELDS[index];
    if (!field) continue;
    const value = clampGene(genome[index] ?? 1) * field.baseline;
    if (field.scope !== "position") {
      if (field.token !== null) weights[field.scope][field.token] = value;
      continue;
    }
    switch (field.id) {
      case "charge":
        weights.charge = value;
        break;
      case "pawn":
        weights.pawn = value;
        break;
      case "advancement":
        weights.advancement = value;
        break;
      case "centerColumn":
        weights.centerColumn = value;
        break;
      case "score":
        weights.score = value;
        break;
      case "zoneControl":
        weights.zoneControl = value;
        break;
      case "zoneCharge":
        weights.zoneCharge = value;
        break;
      case "empowerPower":
        weights.empowerPower = value;
        break;
      case "tokenAligned":
        weights.tokenAligned = value;
        break;
      default:
        break;
    }
  }
  return weights;
}

/** The inverse of decodeGenome; useful for importing hand-picked weights. */
export function encodeWeights(weights: EvalWeights): number[] {
  return GENE_FIELDS.map((field) => {
    if (field.baseline <= 0) return 1;
    return clampGene(readField(weights, field) / field.baseline);
  });
}

// ── deterministic randomness ────────────────────────────────────────────────

export function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromParts(seed: string | number, ...parts: readonly (string | number)[]): number {
  const text = [seed, ...parts].map((part) => String(part)).join("|");
  let hash = 2166136261 >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function randomGaussian(rng: Rng): number {
  const raw = rng();
  const u = Math.max(Number.EPSILON, Math.min(raw, 1 - Number.EPSILON));
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

export function randomInitialGenome(rng: Rng, sigma = INITIAL_GENE_SIGMA): number[] {
  return GENE_FIELDS.map(() => clampGene(Math.exp(randomGaussian(rng) * sigma)));
}

/** Per-gene log-normal mutation, clamped to the multiplier bounds. */
export function mutateGenome(
  genome: readonly number[],
  rng: Rng,
  mutationRate: number,
  mutationSigma: number,
): number[] {
  const rate = Math.min(1, Math.max(0, mutationRate));
  const sigma = Math.max(0, mutationSigma);
  return genome.map((gene) => {
    const value = clampGene(gene);
    if (rate <= 0 || rng() >= rate) return value;
    return clampGene(value * Math.exp(randomGaussian(rng) * sigma));
  });
}

/** Per-gene uniform crossover. */
export function crossoverGenomes(a: readonly number[], b: readonly number[], rng: Rng): number[] {
  return a.map((value, index) => (rng() < 0.5 ? clampGene(value) : clampGene(b[index] ?? value)));
}

/** Binary/tournament selection over a list already sorted from best to worst. */
export function pickTournamentWinner<T>(
  ranked: readonly T[],
  rng: Rng,
  tournamentSize = 3,
): T {
  if (ranked.length === 0) throw new Error("Cannot select from an empty population.");
  const lastIndex = ranked.length - 1;
  let bestIndex = Math.min(lastIndex, Math.max(0, Math.floor(rng() * ranked.length)));
  const rounds = Math.max(1, Math.floor(tournamentSize));
  for (let round = 1; round < rounds; round += 1) {
    const index = Math.min(lastIndex, Math.max(0, Math.floor(rng() * ranked.length)));
    if (index < bestIndex) bestIndex = index;
  }
  const winner = ranked[bestIndex];
  if (winner === undefined) throw new Error("Population selection failed.");
  return winner;
}

// ── round-robin schedule ────────────────────────────────────────────────────

export interface Pairing {
  index: number;
  a: number;
  b: number;
}

export function buildPairings(populationSize: number): Pairing[] {
  const pairings: Pairing[] = [];
  let index = 0;
  for (let a = 0; a < populationSize; a += 1) {
    for (let b = a + 1; b < populationSize; b += 1) {
      pairings.push({ index, a, b });
      index += 1;
    }
  }
  return pairings;
}

export function pairingsPerGeneration(populationSize: number): number {
  return (populationSize * (populationSize - 1)) / 2;
}

export function gamesPerGeneration(populationSize: number, replicas: number): number {
  return pairingsPerGeneration(populationSize) * replicas;
}

export function maxFitnessForTournament(populationSize: number, replicas: number): number {
  return (populationSize - 1) * replicas;
}

/**
 * Replica r of a pairing alternates who plays Bottom. With an even number of
 * replicas both genomes get the first-player seat equally often. For odd
 * replica counts the extra Bottom seat alternates between pairings.
 */
export function aPlaysBottom(pairingIndex: number, replicaIndex: number): boolean {
  return (pairingIndex + replicaIndex) % 2 === 0;
}

// ── fitness ─────────────────────────────────────────────────────────────────

export type GameOutcome = "a" | "b" | "draw";

export interface FitnessStats {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  /** Tournament points: +1 per win, -1 per loss, 0 per draw. */
  fitness: number;
}

export function emptyStats(): FitnessStats {
  return { games: 0, wins: 0, losses: 0, draws: 0, fitness: 0 };
}

/** Record one pairing game against both genomes' stats. */
export function applyGameResult(a: FitnessStats, b: FitnessStats, outcome: GameOutcome): void {
  a.games += 1;
  b.games += 1;
  if (outcome === "a") {
    a.wins += 1;
    b.losses += 1;
    a.fitness += 1;
    b.fitness -= 1;
  } else if (outcome === "b") {
    b.wins += 1;
    a.losses += 1;
    b.fitness += 1;
    a.fitness -= 1;
  } else {
    a.draws += 1;
    b.draws += 1;
  }
}

/** Sort comparator: negative when `a` ranks ahead of `b`. */
export function compareFitnessStats(a: FitnessStats, b: FitnessStats): number {
  if (a.fitness !== b.fitness) return b.fitness - a.fitness;
  if (a.wins !== b.wins) return b.wins - a.wins;
  if (a.draws !== b.draws) return b.draws - a.draws;
  return 0;
}

// ── capped-match adjudication ───────────────────────────────────────────────

export interface MaterialCount {
  pawns: number;
  charges: number;
}

export interface MaterialSummary {
  top: MaterialCount;
  bottom: MaterialCount;
}

export function summarizeMaterial(state: GameState): MaterialSummary {
  const material: MaterialSummary = {
    top: { pawns: 0, charges: 0 },
    bottom: { pawns: 0, charges: 0 },
  };
  for (const pawn of state.pawns) {
    const side = material[pawn.owner];
    side.pawns += 1;
    side.charges += pawn.charges;
  }
  return material;
}

/**
 * Material tie-break used when the 50-move cap is reached. More living pawns
 * wins; if pawn counts are equal, more total charges wins; otherwise a draw.
 */
export function materialWinner(material: MaterialSummary): PlayerId | null {
  if (material.top.pawns !== material.bottom.pawns) {
    return material.top.pawns > material.bottom.pawns ? "top" : "bottom";
  }
  if (material.top.charges !== material.bottom.charges) {
    return material.top.charges > material.bottom.charges ? "top" : "bottom";
  }
  return null;
}
