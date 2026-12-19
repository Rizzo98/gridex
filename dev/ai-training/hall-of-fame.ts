/**
 * Hall of Fame archive management for the co-evolutionary trainer.
 *
 * The archive is split into two independent sections:
 *  - Performance Archive: keeps the historically strongest individuals by
 *    fixed benchmark score.
 *  - Diversity Archive: keeps parameter configurations that are spread apart
 *    in cosine space, regardless of benchmark strength.
 *
 * An individual is stored at most once across both sections. The Performance
 * Archive claims a candidate first; a candidate that is not kept there may be
 * considered by the Diversity Archive.
 */

export interface HallOfFameIndividual {
  id: string;
  generation: number;
  genome: readonly number[];
  label?: string;
}

export interface HallOfFameEntry<T extends HallOfFameIndividual = HallOfFameIndividual> {
  individual: T;
  benchmarkScore: number;
  addedGeneration: number;
}

export interface HallOfFameConfig {
  /** Slots reserved for historically strong individuals (0 disables the section). */
  performanceArchiveSize: number;
  /** Slots reserved for different parameter configurations (0 disables the section). */
  diversityArchiveSize: number;
  /**
   * Cosine similarity threshold. A candidate whose cosine similarity to its
   * nearest Diversity Archive neighbour is greater than or equal to this value
   * is considered redundant (equivalently, cosine distance <= 1 - threshold).
   */
  similarityThreshold: number;
  /** Name of the numeric field on an individual holding its fixed benchmark score. */
  benchmarkScoreKey: string;
}

export const DEFAULT_HALL_OF_FAME_CONFIG: Readonly<HallOfFameConfig> = {
  performanceArchiveSize: 10,
  diversityArchiveSize: 20,
  similarityThreshold: 0.98,
  benchmarkScoreKey: "benchmarkScore",
};

export interface ArchiveOccupancy {
  performance: number;
  diversity: number;
  performanceCapacity: number;
  diversityCapacity: number;
}

export type ArchiveAction =
  | "inserted"
  | "replaced"
  | "rejected"
  | "duplicate"
  | "disabled"
  | "skipped";

export interface ArchiveNeighbor {
  id: string;
  generation: number;
  similarity: number;
  distance: number;
}

export interface ArchiveRemoval {
  id: string;
  generation: number;
  benchmarkScore: number;
}

export interface ArchiveUpdate {
  archive: "performance" | "diversity";
  action: ArchiveAction;
  reason: string;
  benchmarkScore: number;
  removed: ArchiveRemoval | null;
  nearestNeighbor: ArchiveNeighbor | null;
  occupancy: ArchiveOccupancy;
}

export interface HallOfFameUpdate {
  performance: ArchiveUpdate;
  diversity: ArchiveUpdate;
}

export interface HallOfFameOptions<T extends HallOfFameIndividual> {
  performanceArchiveSize?: number;
  diversityArchiveSize?: number;
  similarityThreshold?: number;
  benchmarkScoreKey?: string;
  onLog?: (line: string) => void;
  /** Archived individuals are deep-cloned with structuredClone by default. */
  clone?: (individual: T) => T;
}

export interface HallOfFameSnapshot<T extends HallOfFameIndividual = HallOfFameIndividual> {
  config: HallOfFameConfig;
  occupancy: ArchiveOccupancy;
  performance: HallOfFameEntry<T>[];
  diversity: HallOfFameEntry<T>[];
}

/**
 * Cosine similarity between two parameter vectors. Vectors need not be
 * pre-normalized. Missing entries beyond the shorter vector count as zero.
 *
 * Zero vectors have no direction: two zero vectors are treated as identical
 * (similarity 1) while a zero vector against a non-zero vector has similarity
 * 0, so neither case divides by zero or produces NaN.
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const length = Math.max(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  let identical = true;
  let opposite = true;
  for (let index = 0; index < length; index += 1) {
    const rawA = a[index];
    const rawB = b[index];
    const valueA = typeof rawA === "number" && Number.isFinite(rawA) ? rawA : 0;
    const valueB = typeof rawB === "number" && Number.isFinite(rawB) ? rawB : 0;
    if (valueA !== valueB) identical = false;
    if (valueA !== -valueB) opposite = false;
    dot += valueA * valueB;
    normA += valueA * valueA;
    normB += valueB * valueB;
  }
  if (normA === 0 && normB === 0) return 1;
  if (normA === 0 || normB === 0) return 0;
  if (identical) return 1;
  if (opposite) return -1;
  const similarity = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  if (!Number.isFinite(similarity)) return 0;
  return Math.max(-1, Math.min(1, similarity));
}

/** Cosine distance: 0 for identical directions, 1 for orthogonal, 2 for opposite. */
export function cosineDistance(a: readonly number[], b: readonly number[]): number {
  return 1 - cosineSimilarity(a, b);
}

function genomesEqual(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

function resolveConfig(options: {
  performanceArchiveSize?: number;
  diversityArchiveSize?: number;
  similarityThreshold?: number;
  benchmarkScoreKey?: string;
}): HallOfFameConfig {
  const config: HallOfFameConfig = {
    performanceArchiveSize:
      options.performanceArchiveSize ?? DEFAULT_HALL_OF_FAME_CONFIG.performanceArchiveSize,
    diversityArchiveSize:
      options.diversityArchiveSize ?? DEFAULT_HALL_OF_FAME_CONFIG.diversityArchiveSize,
    similarityThreshold:
      options.similarityThreshold ?? DEFAULT_HALL_OF_FAME_CONFIG.similarityThreshold,
    benchmarkScoreKey: options.benchmarkScoreKey ?? DEFAULT_HALL_OF_FAME_CONFIG.benchmarkScoreKey,
  };
  if (!Number.isInteger(config.performanceArchiveSize) || config.performanceArchiveSize < 0) {
    throw new Error("performanceArchiveSize must be a non-negative integer.");
  }
  if (!Number.isInteger(config.diversityArchiveSize) || config.diversityArchiveSize < 0) {
    throw new Error("diversityArchiveSize must be a non-negative integer.");
  }
  if (
    !Number.isFinite(config.similarityThreshold) ||
    config.similarityThreshold < -1 ||
    config.similarityThreshold > 1
  ) {
    throw new Error("similarityThreshold must be a finite number between -1 and 1.");
  }
  if (config.benchmarkScoreKey.trim() === "") {
    throw new Error("benchmarkScoreKey must not be empty.");
  }
  return config;
}

/**
 * Keeps the two archives for a training run. All insertion logic is pure
 * archive management; the caller supplies fixed benchmark scores and the
 * archive never touches tournament fitness or the evolutionary operators.
 */
export class HallOfFame<T extends HallOfFameIndividual = HallOfFameIndividual> {
  readonly config: HallOfFameConfig;

  private readonly performance: HallOfFameEntry<T>[] = [];
  private readonly diversity: HallOfFameEntry<T>[] = [];
  private readonly onLog: ((line: string) => void) | undefined;
  private readonly clone: (individual: T) => T;

  constructor(options: HallOfFameOptions<T> = {}) {
    this.config = resolveConfig(options);
    this.onLog = options.onLog;
    this.clone = options.clone ?? ((individual) => structuredClone(individual));
  }

  get performanceArchive(): readonly HallOfFameEntry<T>[] {
    return this.performance;
  }

  get diversityArchive(): readonly HallOfFameEntry<T>[] {
    return this.diversity;
  }

  get performanceIndividuals(): readonly T[] {
    return this.performance.map((entry) => entry.individual);
  }

  get diversityIndividuals(): readonly T[] {
    return this.diversity.map((entry) => entry.individual);
  }

  get occupancy(): ArchiveOccupancy {
    return {
      performance: this.performance.length,
      diversity: this.diversity.length,
      performanceCapacity: this.config.performanceArchiveSize,
      diversityCapacity: this.config.diversityArchiveSize,
    };
  }

  get size(): number {
    return this.performance.length + this.diversity.length;
  }

  /**
   * Add one candidate to both archives. The fixed benchmark score is read from
   * the configured field on the candidate. The same individual (same id) is
   * never stored twice, and an individual is kept in at most one section.
   */
  addCandidate(candidate: T): HallOfFameUpdate {
    const benchmarkScore = this.benchmarkScoreOf(candidate);
    const duplicatedInPerformance = this.performance.findIndex(
      (entry) => entry.individual.id === candidate.id,
    );
    const duplicatedInDiversity = this.diversity.findIndex(
      (entry) => entry.individual.id === candidate.id,
    );
    if (duplicatedInPerformance >= 0 || duplicatedInDiversity >= 0) {
      const archive = duplicatedInPerformance >= 0 ? "performance" : "diversity";
      this.log(
        `HOF: ignored duplicate candidate ${this.describe(candidate)} (already in ${archive} archive); occupancy ${this.occupancyText()}`,
      );
      const performanceUpdate: ArchiveUpdate = {
        archive: "performance",
        action: "duplicate",
        reason: `individual ${candidate.id} is already archived`,
        benchmarkScore,
        removed: null,
        nearestNeighbor: null,
        occupancy: this.occupancy,
      };
      const diversityUpdate: ArchiveUpdate = {
        archive: "diversity",
        action: "duplicate",
        reason: `individual ${candidate.id} is already archived`,
        benchmarkScore,
        removed: null,
        nearestNeighbor: null,
        occupancy: this.occupancy,
      };
      return { performance: performanceUpdate, diversity: diversityUpdate };
    }

    const performanceUpdate = this.updatePerformanceArchive(candidate, benchmarkScore);
    const archivedInPerformance =
      this.performance.findIndex(
        (entry) =>
          entry.individual.id === candidate.id ||
          genomesEqual(entry.individual.genome, candidate.genome),
      ) >= 0;
    let diversityUpdate: ArchiveUpdate;
    if (archivedInPerformance) {
      this.removeDiversityDuplicates(candidate);
      diversityUpdate = {
        archive: "diversity",
        action: "skipped",
        reason: "individual is archived in the Performance Archive",
        benchmarkScore,
        removed: null,
        nearestNeighbor: null,
        occupancy: this.occupancy,
      };
    } else {
      diversityUpdate = this.updateDiversityArchive(candidate, benchmarkScore);
    }

    const occupancy = this.occupancy;
    performanceUpdate.occupancy = occupancy;
    diversityUpdate.occupancy = occupancy;
    return { performance: performanceUpdate, diversity: diversityUpdate };
  }

  snapshot(): HallOfFameSnapshot<T> {
    return {
      config: { ...this.config },
      occupancy: this.occupancy,
      performance: this.performance.map((entry) => ({
        ...entry,
        individual: this.clone(entry.individual),
      })),
      diversity: this.diversity.map((entry) => ({
        ...entry,
        individual: this.clone(entry.individual),
      })),
    };
  }

  private updatePerformanceArchive(candidate: T, benchmarkScore: number): ArchiveUpdate {
    if (this.config.performanceArchiveSize === 0) {
      return this.update("performance", "disabled", "performance archive capacity is 0", benchmarkScore);
    }

    const duplicateIndex = this.performance.findIndex((entry) =>
      genomesEqual(entry.individual.genome, candidate.genome),
    );
    if (duplicateIndex >= 0) {
      const existing = this.performance[duplicateIndex];
      if (!existing) throw new Error("Performance Archive index out of range.");
      if (benchmarkScore > existing.benchmarkScore) {
        const removed = this.removalOf(existing);
        this.performance[duplicateIndex] = this.makeEntry(candidate, benchmarkScore);
        this.log(
          `HOF: ${this.describe(candidate)} replacing ${this.describe(existing.individual)} in Performance Archive (same parameter vector, benchmark_score ${benchmarkScore} > ${existing.benchmarkScore}); occupancy ${this.occupancyText()}`,
        );
        return this.update(
          "performance",
          "replaced",
          "duplicate parameter vector with a higher benchmark score",
          benchmarkScore,
          removed,
        );
      }
      this.log(
        `HOF: rejected ${this.describe(candidate)} from Performance Archive (duplicate parameter vector already archived, benchmark_score ${benchmarkScore}); occupancy ${this.occupancyText()}`,
      );
      return this.update(
        "performance",
        "rejected",
        "duplicate parameter vector already in the Performance Archive",
        benchmarkScore,
      );
    }

    if (this.performance.length < this.config.performanceArchiveSize) {
      this.performance.push(this.makeEntry(candidate, benchmarkScore));
      this.log(
        `HOF: inserted ${this.describe(candidate)} into Performance Archive (benchmark_score ${benchmarkScore}); occupancy ${this.occupancyText()}`,
      );
      return this.update("performance", "inserted", "available capacity", benchmarkScore);
    }

    let weakestIndex = 0;
    for (let index = 1; index < this.performance.length; index += 1) {
      const current = this.performance[index];
      const weakest = this.performance[weakestIndex];
      if (!current || !weakest) continue;
      if (current.benchmarkScore < weakest.benchmarkScore) weakestIndex = index;
    }
    const weakest = this.performance[weakestIndex];
    if (!weakest) throw new Error("Performance Archive is empty while full.");

    if (benchmarkScore > weakest.benchmarkScore) {
      const removed = this.removalOf(weakest);
      this.performance[weakestIndex] = this.makeEntry(candidate, benchmarkScore);
      this.log(
        `HOF: ${this.describe(candidate)} replacing ${this.describe(weakest.individual)} in Performance Archive (benchmark_score ${benchmarkScore} > ${weakest.benchmarkScore}); removed ${this.describe(weakest.individual)} due to archive capacity constraints; occupancy ${this.occupancyText()}`,
      );
      return this.update(
        "performance",
        "replaced",
        "higher benchmark score than the weakest archived individual",
        benchmarkScore,
        removed,
      );
    }

    this.log(
      `HOF: rejected ${this.describe(candidate)} from Performance Archive (benchmark_score ${benchmarkScore} is not higher than weakest archived score ${weakest.benchmarkScore}); occupancy ${this.occupancyText()}`,
    );
    return this.update(
      "performance",
      "rejected",
      "benchmark score is not higher than the weakest archived individual",
      benchmarkScore,
    );
  }

  private updateDiversityArchive(candidate: T, benchmarkScore: number): ArchiveUpdate {
    if (this.config.diversityArchiveSize === 0) {
      return this.update("diversity", "disabled", "diversity archive capacity is 0", benchmarkScore);
    }

    const nearestMatch = this.nearestNeighbor(candidate.genome);
    const nearest = nearestMatch?.neighbor ?? null;
    const similarityThreshold = this.config.similarityThreshold;
    if (nearestMatch && nearestMatch.neighbor.similarity >= similarityThreshold) {
      const neighborIndex = nearestMatch.index;
      const neighbor = this.diversity[neighborIndex];
      if (!neighbor) throw new Error("Diversity Archive index out of range.");
      if (benchmarkScore > neighbor.benchmarkScore) {
        const removed = this.removalOf(neighbor);
        this.diversity[neighborIndex] = this.makeEntry(candidate, benchmarkScore);
        this.log(
          `HOF: ${this.describe(candidate)} replacing ${this.describe(neighbor.individual)} in Diversity Archive as redundant but stronger (benchmark_score ${benchmarkScore} > ${neighbor.benchmarkScore}, ${this.neighborText(nearest)}, similarity_threshold ${similarityThreshold}); occupancy ${this.occupancyText()}`,
        );
        return this.update(
          "diversity",
          "replaced",
          "redundant candidate has a higher benchmark score than its nearest neighbour",
          benchmarkScore,
          removed,
          nearest,
        );
      }
      this.log(
        `HOF: rejected ${this.describe(candidate)} from Diversity Archive as redundant (benchmark_score ${benchmarkScore}, ${this.neighborText(nearest)}, similarity_threshold ${similarityThreshold}); occupancy ${this.occupancyText()}`,
      );
      return this.update(
        "diversity",
        "rejected",
        "redundant parameter vector and not a stronger benchmark score",
        benchmarkScore,
        null,
        nearest,
      );
    }

    if (this.diversity.length < this.config.diversityArchiveSize) {
      this.diversity.push(this.makeEntry(candidate, benchmarkScore));
      this.log(
        `HOF: inserted ${this.describe(candidate)} into Diversity Archive (benchmark_score ${benchmarkScore}, ${this.neighborText(nearest)}); occupancy ${this.occupancyText()}`,
      );
      return this.update(
        "diversity",
        "inserted",
        "available capacity and sufficiently different",
        benchmarkScore,
        null,
        nearest,
      );
    }

    const victim = this.mostRedundantEntry();
    const victimEntry = this.diversity[victim.index];
    if (!victimEntry) throw new Error("Diversity Archive is empty while full.");
    const removed = this.removalOf(victimEntry);
    this.diversity[victim.index] = this.makeEntry(candidate, benchmarkScore);
    const victimNeighborText = Number.isFinite(victim.nearestDistance)
      ? `most redundant individual, nearest_distance ${victim.nearestDistance.toFixed(4)}`
      : "only archived individual";
    this.log(
      `HOF: removed ${this.describe(victimEntry.individual)} from Diversity Archive due to archive capacity constraints (${victimNeighborText}); inserted ${this.describe(candidate)} (benchmark_score ${benchmarkScore}, ${this.neighborText(nearest)}); occupancy ${this.occupancyText()}`,
    );
    return this.update(
      "diversity",
      "replaced",
      "archive full; replaced the most redundant individual",
      benchmarkScore,
      removed,
      nearest,
    );
  }

  private mostRedundantEntry(): { index: number; nearestDistance: number } {
    let victimIndex = -1;
    let victimDistance = Number.POSITIVE_INFINITY;
    let victimScore = Number.POSITIVE_INFINITY;
    for (let index = 0; index < this.diversity.length; index += 1) {
      const entry = this.diversity[index];
      if (!entry) continue;
      let nearestDistance = Number.POSITIVE_INFINITY;
      for (let otherIndex = 0; otherIndex < this.diversity.length; otherIndex += 1) {
        if (otherIndex === index) continue;
        const other = this.diversity[otherIndex];
        if (!other) continue;
        const distance = cosineDistance(entry.individual.genome, other.individual.genome);
        if (distance < nearestDistance) nearestDistance = distance;
      }
      const moreRedundant =
        victimIndex < 0 ||
        nearestDistance < victimDistance ||
        (nearestDistance === victimDistance && entry.benchmarkScore < victimScore);
      if (moreRedundant) {
        victimIndex = index;
        victimDistance = nearestDistance;
        victimScore = entry.benchmarkScore;
      }
    }
    if (victimIndex < 0) throw new Error("Diversity Archive has no entries to replace.");
    return { index: victimIndex, nearestDistance: victimDistance };
  }

  private nearestNeighbor(
    genome: readonly number[],
  ): { index: number; neighbor: ArchiveNeighbor } | null {
    let nearest: { index: number; neighbor: ArchiveNeighbor } | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < this.diversity.length; index += 1) {
      const entry = this.diversity[index];
      if (!entry) continue;
      const similarity = cosineSimilarity(genome, entry.individual.genome);
      const distance = 1 - similarity;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = {
          index,
          neighbor: {
            id: entry.individual.id,
            generation: entry.individual.generation,
            similarity,
            distance,
          },
        };
      }
    }
    return nearest;
  }

  private removeDiversityDuplicates(candidate: T): void {
    for (let index = this.diversity.length - 1; index >= 0; index -= 1) {
      const entry = this.diversity[index];
      if (!entry) continue;
      if (
        entry.individual.id === candidate.id ||
        genomesEqual(entry.individual.genome, candidate.genome)
      ) {
        this.diversity.splice(index, 1);
        this.log(
          `HOF: removed ${this.describe(entry.individual)} from Diversity Archive to avoid duplicating ${this.describe(candidate)} in the Performance Archive; occupancy ${this.occupancyText()}`,
        );
      }
    }
  }

  private benchmarkScoreOf(individual: T): number {
    const key = this.config.benchmarkScoreKey;
    const raw = (individual as unknown as Record<string, unknown>)[key];
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
      throw new Error(
        `Hall of Fame candidate ${individual.id} has no finite benchmark score at "${key}".`,
      );
    }
    return raw;
  }

  private makeEntry(individual: T, benchmarkScore: number): HallOfFameEntry<T> {
    return {
      individual: this.clone(individual),
      benchmarkScore,
      addedGeneration: individual.generation,
    };
  }

  private removalOf(entry: HallOfFameEntry<T>): ArchiveRemoval {
    return {
      id: entry.individual.id,
      generation: entry.individual.generation,
      benchmarkScore: entry.benchmarkScore,
    };
  }

  private update(
    archive: "performance" | "diversity",
    action: ArchiveAction,
    reason: string,
    benchmarkScore: number,
    removed: ArchiveRemoval | null = null,
    nearestNeighbor: ArchiveNeighbor | null = null,
  ): ArchiveUpdate {
    return {
      archive,
      action,
      reason,
      benchmarkScore,
      removed,
      nearestNeighbor,
      occupancy: this.occupancy,
    };
  }

  private neighborText(neighbor: ArchiveNeighbor | null): string {
    if (!neighbor) return "nearest_neighbor none (archive empty)";
    return (
      `nearest_neighbor ${neighbor.id} (generation ${neighbor.generation}) ` +
      `cosine_similarity ${neighbor.similarity.toFixed(4)} cosine_distance ${neighbor.distance.toFixed(4)}`
    );
  }

  private describe(individual: HallOfFameIndividual): string {
    return `${individual.id} (generation ${individual.generation})`;
  }

  private occupancyText(): string {
    const occupancy = this.occupancy;
    return (
      `performance ${occupancy.performance}/${occupancy.performanceCapacity}, ` +
      `diversity ${occupancy.diversity}/${occupancy.diversityCapacity}`
    );
  }

  private log(line: string): void {
    this.onLog?.(line);
  }
}
