import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AI_CONFIG } from "../../src/config.ts";
import type { EvalWeights } from "../../src/ai.ts";
import type { PlayerId } from "../../src/types.ts";
import { evaluateBenchmark } from "./benchmark.ts";
import type { BenchmarkConfig, BenchmarkEvaluation } from "./benchmark.ts";
import { HallOfFame } from "./hall-of-fame.ts";
import type { HallOfFameSnapshot } from "./hall-of-fame.ts";
import {
  GENE_COUNT,
  GENE_FIELDS,
  GENE_MAX,
  GENE_MIN,
  aPlaysBottom,
  applyGameResult,
  baselineGenome,
  buildPairings,
  compareFitnessStats,
  crossoverGenomes,
  decodeGenome,
  emptyStats,
  gamesPerGeneration,
  maxFitnessForTournament,
  mulberry32,
  mutateGenome,
  pairingsPerGeneration,
  pickTournamentWinner,
  randomInitialGenome,
  seedFromParts,
} from "./ga.ts";
import type { FitnessStats, GameOutcome, GeneField, MaterialSummary, Pairing } from "./ga.ts";
import type { AdjudicationMode, MatchResult, MatchTermination } from "./match.ts";
import { MatchWorkerPool } from "./pool.ts";

export const HISTORY_LIMIT = 300;
export const RECENT_GAME_LIMIT = 60;
export const EVOLUTION_TOURNAMENT_SIZE = 3;
const BENCHMARK_SCORE_FIELD = "benchmarkScore";
const INDIVIDUAL_FIELDS = new Set([
  "id",
  "label",
  "generation",
  "index",
  "origin",
  "parents",
  "genome",
  "weights",
  "stats",
  BENCHMARK_SCORE_FIELD,
]);

export type RunStatus = "running" | "complete" | "error";
export type RunPhase = "starting" | "playing" | "evolving" | "complete" | "error";
export type IndividualOrigin = "baseline" | "random" | "elite" | "offspring";

export interface TrainingConfig {
  populationSize: number;
  replicas: number;
  /** 0 runs forever. */
  generations: number;
  maxMoves: number;
  /** Number of match worker threads used to play tournament games (at least 1). */
  workers: number;
  /**
   * Fixed search depth in manoeuvres (plies). Should cover at least one full
   * round — 2 turns × 2 manoeuvres = 4 plies — so reachable end-of-round zone
   * scoring is visible to the search. The CLI enforces a minimum of 4.
   */
  depth: number;
  temperature: number;
  mutationRate: number;
  mutationSigma: number;
  crossoverRate: number;
  eliteCount: number;
  adjudicate: AdjudicationMode;
  seed: string;
  /** Performance Archive capacity; defaults to 10 (see hall-of-fame.ts). */
  performanceArchiveSize?: number;
  /** Diversity Archive capacity; defaults to 20 (see hall-of-fame.ts). */
  diversityArchiveSize?: number;
  /** Cosine similarity threshold; defaults to 0.98 (see hall-of-fame.ts). */
  similarityThreshold?: number;
  /** Field on each individual holding its fixed benchmark score; defaults to benchmarkScore. */
  benchmarkScoreKey?: string;
}

export interface TrainingDerived {
  pairingsPerGeneration: number;
  gamesPerGeneration: number;
  maxFitness: number;
  geneCount: number;
  geneMin: number;
  geneMax: number;
}

export interface TrainingConfigView extends Required<TrainingConfig>, TrainingDerived {
  fields: readonly GeneField[];
  baselineWeights: EvalWeights;
}

export function trainingDerived(config: TrainingConfig): TrainingDerived {
  return {
    pairingsPerGeneration: pairingsPerGeneration(config.populationSize),
    gamesPerGeneration: gamesPerGeneration(config.populationSize, config.replicas),
    maxFitness: maxFitnessForTournament(config.populationSize, config.replicas),
    geneCount: GENE_COUNT,
    geneMin: GENE_MIN,
    geneMax: GENE_MAX,
  };
}

export interface Individual {
  id: string;
  label: string;
  generation: number;
  index: number;
  origin: IndividualOrigin;
  parents: string[];
  genome: number[];
  weights: EvalWeights;
  stats: FitnessStats;
  /** Fixed benchmark score, independent of the current generation's opponents. */
  benchmarkScore: number;
}

export interface TrainingRunOptions {
  config: TrainingConfig;
  runId: string;
  runDir: string;
  onUpdate?: () => void;
  onLog?: (line: string) => void;
}

export interface GameRecord {
  game: number;
  generation: number;
  pairingIndex: number;
  replicaIndex: number;
  bottomId: string;
  bottomLabel: string;
  topId: string;
  topLabel: string;
  winnerId: string | null;
  winnerLabel: string | null;
  winnerSide: PlayerId | null;
  pointsBottom: number;
  pointsTop: number;
  plies: number;
  termination: MatchTermination;
  material: MaterialSummary;
  scores: Record<PlayerId, number>;
  durationMs: number;
}

export interface GenerationRecord {
  generation: number;
  startedAt: number;
  completedAt: number;
  durationMs: number;
  games: number;
  eliminations: number;
  adjudicated: number;
  draws: number;
  populationSize: number;
  bestFitness: number;
  medianFitness: number;
  meanFitness: number;
  meanAbsoluteFitness: number;
  worstFitness: number;
  bestId: string;
  bestLabel: string;
  bestOrigin: IndividualOrigin;
  bestStats: FitnessStats;
  newAllTimeBest: boolean;
}

export interface TournamentSnapshot {
  generation: number;
  startedAt: number;
  gamesCompleted: number;
  gamesTotal: number;
  pairingsCompleted: number;
  pairingsTotal: number;
}

export interface RunTotals {
  gamesPlayed: number;
  draws: number;
  adjudicated: number;
  eliminations: number;
  topWins: number;
  bottomWins: number;
}

export interface RunSnapshot {
  runId: string;
  startedAt: number;
  updatedAt: number;
  finishedAt: number | null;
  status: RunStatus;
  phase: RunPhase;
  error: string | null;
  runDir: string;
  config: TrainingConfigView;
  generation: number;
  generationsCompleted: number;
  standings: Individual[];
  history: GenerationRecord[];
  bestEver: Individual | null;
  totals: RunTotals;
  recentGames: GameRecord[];
  tournament: TournamentSnapshot;
  hallOfFame: HallOfFameSnapshot<Individual>;
}

function emptyTotals(): RunTotals {
  return { gamesPlayed: 0, draws: 0, adjudicated: 0, eliminations: 0, topWins: 0, bottomWins: 0 };
}

function cloneWeights(weights: EvalWeights): EvalWeights {
  return {
    ...weights,
    tokenInHand: { ...weights.tokenInHand },
    tokenActive: { ...weights.tokenActive },
    tokenConsumed: { ...weights.tokenConsumed },
  };
}

function cloneIndividual(individual: Individual): Individual {
  return {
    ...individual,
    parents: [...individual.parents],
    genome: [...individual.genome],
    weights: cloneWeights(individual.weights),
    stats: { ...individual.stats },
  };
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  if (sorted.length % 2 === 1) return upper;
  const lower = sorted[middle - 1] ?? upper;
  return (lower + upper) / 2;
}

function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

/**
 * One evolutionary training run: build an initial population, play a full
 * round-robin tournament (N color-balanced replicas per pairing), rank by
 * fitness, then breed the next generation with elitism, crossover and
 * mutation. All state is exposed as a plain snapshot for the dashboard.
 */
export class TrainingRun {
  readonly config: TrainingConfig;
  readonly runId: string;
  readonly runDir: string;
  readonly startedAt: number;
  readonly hallOfFame: HallOfFame<Individual>;

  status: RunStatus = "running";
  phase: RunPhase = "starting";
  generation = 1;
  generationsCompleted = 0;
  finishedAt: number | null = null;
  error: string | null = null;

  population: Individual[] = [];
  pairings: Pairing[] = [];
  history: GenerationRecord[] = [];
  bestEver: Individual | null = null;
  recentGames: GameRecord[] = [];
  totals: RunTotals = emptyTotals();

  gamesCompleted = 0;
  totalGamesPlayed = 0;
  generationStartedAt = 0;

  onUpdate: (() => void) | undefined;
  onLog: ((line: string) => void) | undefined;

  private started = false;
  private pool: MatchWorkerPool | null = null;
  private generationDraws = 0;
  private generationAdjudicated = 0;
  private generationEliminations = 0;
  private readonly benchmarkCache = new Map<string, Promise<BenchmarkEvaluation>>();

  constructor(options: TrainingRunOptions) {
    this.config = { ...options.config };
    if (!Number.isInteger(this.config.workers) || this.config.workers < 1) {
      throw new Error("TrainingRun requires at least one match worker thread.");
    }
    this.runId = options.runId;
    this.runDir = options.runDir;
    this.startedAt = Date.now();
    this.onUpdate = options.onUpdate;
    this.onLog = options.onLog;
    const benchmarkScoreKey = this.config.benchmarkScoreKey ?? BENCHMARK_SCORE_FIELD;
    if (benchmarkScoreKey !== BENCHMARK_SCORE_FIELD && INDIVIDUAL_FIELDS.has(benchmarkScoreKey)) {
      throw new Error(
        `benchmarkScoreKey "${benchmarkScoreKey}" would overwrite an existing Individual field.`,
      );
    }
    this.hallOfFame = new HallOfFame<Individual>({
      performanceArchiveSize: this.config.performanceArchiveSize,
      diversityArchiveSize: this.config.diversityArchiveSize,
      similarityThreshold: this.config.similarityThreshold,
      benchmarkScoreKey: this.config.benchmarkScoreKey,
      onLog: (line) => this.onLog?.(line),
    });
    this.population = this.createInitialPopulation();
    this.generation = 1;
    this.prepareGeneration();
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    try {
      await mkdir(this.runDir, { recursive: true });
      await this.saveConfig();
      this.phase = "playing";
      this.onUpdate?.();
      while (true) {
        await this.runTournament();
        const finished = await this.completeGeneration();
        if (finished) return;
        this.evolveToNextGeneration();
      }
    } catch (caught) {
      this.error = caught instanceof Error ? caught.message : String(caught);
      this.status = "error";
      this.phase = "error";
      this.finishedAt = Date.now();
      this.onLog?.(caught instanceof Error ? (caught.stack ?? caught.message) : this.error);
      this.onUpdate?.();
    } finally {
      await this.pool?.close();
      this.pool = null;
    }
  }

  private makeIndividual(
    genome: number[],
    generation: number,
    index: number,
    origin: IndividualOrigin,
    parents: string[],
  ): Individual {
    const number = String(index + 1).padStart(2, "0");
    return {
      id: `g${generation}-i${number}`,
      label: `G${generation}-${number}`,
      generation,
      index,
      origin,
      parents,
      genome,
      weights: decodeGenome(genome),
      stats: emptyStats(),
      benchmarkScore: 0,
    };
  }

  private createInitialPopulation(): Individual[] {
    const rng = mulberry32(seedFromParts(this.config.seed, "initial-population"));
    const population: Individual[] = [];
    for (let index = 0; index < this.config.populationSize; index += 1) {
      const genome = index === 0 ? baselineGenome() : randomInitialGenome(rng);
      population.push(
        this.makeIndividual(
          genome,
          1,
          index,
          index === 0 ? "baseline" : "random",
          [],
        ),
      );
    }
    return population;
  }

  private prepareGeneration(): void {
    this.pairings = buildPairings(this.config.populationSize);
    this.gamesCompleted = 0;
    this.generationStartedAt = Date.now();
    this.generationDraws = 0;
    this.generationAdjudicated = 0;
    this.generationEliminations = 0;
  }

  private rankPopulation(): Individual[] {
    return [...this.population].sort((a, b) => {
      const byStats = compareFitnessStats(a.stats, b.stats);
      if (byStats !== 0) return byStats;
      return a.id.localeCompare(b.id);
    });
  }

  private async runTournament(): Promise<void> {
    this.phase = "playing";
    this.onUpdate?.();

    const pool = (this.pool ??= new MatchWorkerPool(this.config.workers));
    const matches: Promise<void>[] = [];
    for (const pairing of this.pairings) {
      const genomeA = this.population[pairing.a];
      const genomeB = this.population[pairing.b];
      if (!genomeA || !genomeB) throw new Error("Pairing refers to a missing genome.");

      for (let replica = 0; replica < this.config.replicas; replica += 1) {
        const aBottom = aPlaysBottom(pairing.index, replica);
        matches.push(
          this.playTournamentGame(pool, pairing, replica, genomeA, genomeB, aBottom),
        );
      }
    }
    await Promise.all(matches);
  }

  private async playTournamentGame(
    pool: MatchWorkerPool,
    pairing: Pairing,
    replica: number,
    genomeA: Individual,
    genomeB: Individual,
    aBottom: boolean,
  ): Promise<void> {
    const bottom = aBottom ? genomeA : genomeB;
    const top = aBottom ? genomeB : genomeA;
    const result = await pool.run({
      topWeights: top.weights,
      bottomWeights: bottom.weights,
      seed: seedFromParts(this.config.seed, "game", this.generation, pairing.index, replica),
      depth: this.config.depth,
      temperature: this.config.temperature,
      maxMoves: this.config.maxMoves,
      adjudicate: this.config.adjudicate,
    });
    this.recordTournamentGame(pairing, replica, genomeA, genomeB, bottom, top, aBottom, result);
  }

  private recordTournamentGame(
    pairing: Pairing,
    replica: number,
    genomeA: Individual,
    genomeB: Individual,
    bottom: Individual,
    top: Individual,
    aBottom: boolean,
    result: MatchResult,
  ): void {
    const outcome: GameOutcome =
      result.winner === null
        ? "draw"
        : result.winner === "bottom"
          ? aBottom
            ? "a"
            : "b"
          : aBottom
            ? "b"
            : "a";
    applyGameResult(genomeA.stats, genomeB.stats, outcome);

    this.totalGamesPlayed += 1;
    this.gamesCompleted += 1;
    this.totals.gamesPlayed += 1;

    if (result.winner === null) {
      this.generationDraws += 1;
      this.totals.draws += 1;
    } else {
      if (result.winner === "top") this.totals.topWins += 1;
      else this.totals.bottomWins += 1;
      if (result.termination === "adjudicated") {
        this.generationAdjudicated += 1;
        this.totals.adjudicated += 1;
      } else if (result.termination === "elimination") {
        this.generationEliminations += 1;
        this.totals.eliminations += 1;
      }
    }

    const pointsBottom = result.winner === "bottom" ? 1 : result.winner === "top" ? -1 : 0;
    const winner = result.winner === "bottom" ? bottom : result.winner === "top" ? top : null;
    const record: GameRecord = {
      game: this.totalGamesPlayed,
      generation: this.generation,
      pairingIndex: pairing.index,
      replicaIndex: replica,
      bottomId: bottom.id,
      bottomLabel: bottom.label,
      topId: top.id,
      topLabel: top.label,
      winnerId: winner?.id ?? null,
      winnerLabel: winner?.label ?? null,
      winnerSide: result.winner,
      pointsBottom,
      pointsTop: -pointsBottom,
      plies: result.plies,
      termination: result.termination,
      material: result.material,
      scores: result.scores,
      durationMs: Math.round(result.durationMs * 10) / 10,
    };
    this.recentGames.unshift(record);
    if (this.recentGames.length > RECENT_GAME_LIMIT) {
      this.recentGames.length = RECENT_GAME_LIMIT;
    }

    this.onUpdate?.();
  }

  private async saveConfig(): Promise<void> {
    const config = this.resolvedConfig();
    const data = {
      runId: this.runId,
      startedAt: new Date(this.startedAt).toISOString(),
      config,
      derived: trainingDerived(config),
      fields: GENE_FIELDS,
      baselineWeights: AI_CONFIG.weights,
    };
    await writeFile(join(this.runDir, "config.json"), `${JSON.stringify(data, null, 2)}\n`, "utf8");
  }

  private async saveResults(): Promise<void> {
    const updatedAt = new Date().toISOString();
    const config = this.resolvedConfig();
    const historyData = {
      runId: this.runId,
      updatedAt,
      generationsCompleted: this.generationsCompleted,
      history: this.history,
    };
    const hallOfFameData = {
      runId: this.runId,
      updatedAt,
      ...this.hallOfFame.snapshot(),
    };
    const writes = [
      writeFile(join(this.runDir, "history.json"), `${JSON.stringify(historyData, null, 2)}\n`, "utf8"),
      writeFile(
        join(this.runDir, "hall-of-fame.json"),
        `${JSON.stringify(hallOfFameData, null, 2)}\n`,
        "utf8",
      ),
    ];

    if (this.bestEver) {
      const best = this.bestEver;
      const bestData = {
        runId: this.runId,
        savedAt: updatedAt,
        generation: best.generation,
        id: best.id,
        label: best.label,
        origin: best.origin,
        fitness: best.stats.fitness,
        benchmarkScore: best.benchmarkScore,
        maxFitness: trainingDerived(config).maxFitness,
        stats: best.stats,
        genome: best.genome,
        weights: best.weights,
        config,
      };
      writes.push(
        writeFile(join(this.runDir, "best.json"), `${JSON.stringify(bestData, null, 2)}\n`, "utf8"),
      );
    }

    await Promise.all(writes);
  }

  private resolvedConfig(): Required<TrainingConfig> {
    const hallOfFame = this.hallOfFame.config;
    return {
      ...this.config,
      performanceArchiveSize: hallOfFame.performanceArchiveSize,
      diversityArchiveSize: hallOfFame.diversityArchiveSize,
      similarityThreshold: hallOfFame.similarityThreshold,
      benchmarkScoreKey: hallOfFame.benchmarkScoreKey,
    };
  }

  private benchmarkConfig(): BenchmarkConfig {
    return {
      seed: this.config.seed,
      depth: this.config.depth,
      temperature: this.config.temperature,
      maxMoves: this.config.maxMoves,
      adjudicate: this.config.adjudicate,
    };
  }

  private evaluateBenchmarkCached(individual: Individual): Promise<BenchmarkEvaluation> {
    const cacheKey = individual.genome.join(",");
    const cached = this.benchmarkCache.get(cacheKey);
    if (cached) return cached;
    const pool = (this.pool ??= new MatchWorkerPool(this.config.workers));
    const pending = evaluateBenchmark(individual.weights, this.benchmarkConfig(), (request) =>
      pool.run(request),
    ).catch((caught: unknown) => {
      this.benchmarkCache.delete(cacheKey);
      throw caught;
    });
    this.benchmarkCache.set(cacheKey, pending);
    return pending;
  }

  private storeBenchmarkScore(individual: Individual, score: number): void {
    individual.benchmarkScore = score;
    const key = this.hallOfFame.config.benchmarkScoreKey;
    if (key === BENCHMARK_SCORE_FIELD) return;
    const target = individual as unknown as Record<string, unknown>;
    if (target[key] === undefined || typeof target[key] === "number") {
      target[key] = score;
    }
  }

  private async updateHallOfFame(individuals: readonly Individual[]): Promise<void> {
    const evaluations = await Promise.all(
      individuals.map((individual) => this.evaluateBenchmarkCached(individual)),
    );
    for (let index = 0; index < individuals.length; index += 1) {
      const individual = individuals[index];
      const evaluation = evaluations[index];
      if (!individual || !evaluation) continue;
      this.storeBenchmarkScore(individual, evaluation.score);
    }
    for (const individual of individuals) {
      this.hallOfFame.addCandidate(individual);
    }
  }

  private async completeGeneration(): Promise<boolean> {
    await this.updateHallOfFame(this.population);
    const ranked = this.rankPopulation();
    const generationBest = ranked[0];
    if (!generationBest) throw new Error("Generation finished without any individuals.");

    const fitnessValues = ranked.map((individual) => individual.stats.fitness);
    const ascending = [...fitnessValues].sort((a, b) => a - b);
    const sum = fitnessValues.reduce((total, value) => total + value, 0);
    const absoluteSum = fitnessValues.reduce((total, value) => total + Math.abs(value), 0);
    const completedAt = Date.now();
    const newAllTimeBest =
      this.bestEver === null ||
      compareFitnessStats(generationBest.stats, this.bestEver.stats) < 0;
    if (newAllTimeBest) this.bestEver = cloneIndividual(generationBest);

    this.generationsCompleted += 1;
    const record: GenerationRecord = {
      generation: this.generation,
      startedAt: this.generationStartedAt,
      completedAt,
      durationMs: completedAt - this.generationStartedAt,
      games: this.gamesCompleted,
      eliminations: this.generationEliminations,
      adjudicated: this.generationAdjudicated,
      draws: this.generationDraws,
      populationSize: this.population.length,
      bestFitness: generationBest.stats.fitness,
      medianFitness: median(fitnessValues),
      meanFitness: sum / fitnessValues.length,
      meanAbsoluteFitness: absoluteSum / fitnessValues.length,
      worstFitness: ascending[0] ?? 0,
      bestId: generationBest.id,
      bestLabel: generationBest.label,
      bestOrigin: generationBest.origin,
      bestStats: { ...generationBest.stats },
      newAllTimeBest,
    };
    this.history.push(record);
    if (this.history.length > HISTORY_LIMIT) {
      this.history.splice(0, this.history.length - HISTORY_LIMIT);
    }

    this.phase = "evolving";
    this.onUpdate?.();
    await this.saveResults();

    const limit = this.config.generations > 0 ? `/${this.config.generations}` : "";
    const duration = (record.durationMs / 1000).toFixed(1);
    this.onLog?.(
      `generation ${this.generation}${limit} · ${record.games} games · ` +
        `best ${formatSigned(record.bestFitness)} (${record.bestLabel}, ${record.bestStats.wins}W ${record.bestStats.losses}L ${record.bestStats.draws}D) · ` +
        `median ${formatSigned(record.medianFitness)} · ${duration}s` +
        `${newAllTimeBest ? " · new all-time best" : ""}`,
    );

    if (this.config.generations > 0 && this.generation >= this.config.generations) {
      this.status = "complete";
      this.phase = "complete";
      this.finishedAt = Date.now();
      this.onUpdate?.();
      this.onLog?.(`Training complete. Best weights saved to ${join(this.runDir, "best.json")}`);
      return true;
    }
    return false;
  }

  private evolveToNextGeneration(): void {
    const ranked = this.rankPopulation();
    const rng = mulberry32(seedFromParts(this.config.seed, "evolve", this.generation));
    const nextGeneration = this.generation + 1;
    const next: Individual[] = [];
    const eliteCount = Math.min(this.config.eliteCount, ranked.length - 1);

    for (let index = 0; index < eliteCount; index += 1) {
      const elite = ranked[index];
      if (!elite) continue;
      next.push(
        this.makeIndividual(
          [...elite.genome],
          nextGeneration,
          next.length,
          "elite",
          [elite.id],
        ),
      );
    }

    while (next.length < this.config.populationSize) {
      const mother = pickTournamentWinner(ranked, rng, EVOLUTION_TOURNAMENT_SIZE);
      const father = pickTournamentWinner(ranked, rng, EVOLUTION_TOURNAMENT_SIZE);
      const crossed = rng() < this.config.crossoverRate;
      let genome = crossed
        ? crossoverGenomes(mother.genome, father.genome, rng)
        : [...mother.genome];
      const parents = crossed ? [mother.id, father.id] : [mother.id];
      genome = mutateGenome(genome, rng, this.config.mutationRate, this.config.mutationSigma);
      next.push(
        this.makeIndividual(genome, nextGeneration, next.length, "offspring", parents),
      );
    }

    this.population = next;
    this.generation = nextGeneration;
    this.prepareGeneration();
    this.phase = "playing";
    this.onUpdate?.();
  }

  snapshot(): RunSnapshot {
    const derived = trainingDerived(this.config);
    const standings = this.rankPopulation().map((individual) => cloneIndividual(individual));
    return {
      runId: this.runId,
      startedAt: this.startedAt,
      updatedAt: Date.now(),
      finishedAt: this.finishedAt,
      status: this.status,
      phase: this.phase,
      error: this.error,
      runDir: this.runDir,
      config: {
        ...this.resolvedConfig(),
        ...derived,
        fields: GENE_FIELDS,
        baselineWeights: AI_CONFIG.weights,
      },
      generation: this.generation,
      generationsCompleted: this.generationsCompleted,
      standings,
      history: [...this.history],
      bestEver: this.bestEver ? cloneIndividual(this.bestEver) : null,
      totals: { ...this.totals },
      recentGames: [...this.recentGames],
      hallOfFame: this.hallOfFame.snapshot(),
      tournament: {
        generation: this.generation,
        startedAt: this.generationStartedAt,
        gamesCompleted: this.gamesCompleted,
        gamesTotal: derived.gamesPerGeneration,
        pairingsCompleted: Math.floor(this.gamesCompleted / Math.max(1, this.config.replicas)),
        pairingsTotal: derived.pairingsPerGeneration,
      },
    };
  }
}
