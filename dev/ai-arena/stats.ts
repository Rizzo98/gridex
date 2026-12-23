import type {
  ArenaMatchResult,
  ArenaStatsSnapshot,
  HistogramBin,
  MatchTermination,
  ParticipantId,
  ParticipantStats,
  TerminationStat,
} from "./types.ts";

interface NumberBin {
  label: string;
  min: number;
  /** Exclusive upper bound. */
  max: number;
}

const GAP_BINS: readonly NumberBin[] = [
  { label: "0", min: 0, max: 1 },
  { label: "1–2", min: 1, max: 3 },
  { label: "3–5", min: 3, max: 6 },
  { label: "6–10", min: 6, max: 11 },
  { label: "11–15", min: 11, max: 16 },
  { label: "16–20", min: 16, max: 21 },
  { label: "21–30", min: 21, max: 31 },
  { label: "31+", min: 31, max: Infinity },
];

const TURN_PLY_BINS: readonly NumberBin[] = [
  { label: "1", min: 1, max: 2 },
  { label: "2", min: 2, max: 3 },
  { label: "3", min: 3, max: 4 },
  { label: "4", min: 4, max: 5 },
  { label: "5", min: 5, max: 6 },
  { label: "6–8", min: 6, max: 9 },
  { label: "9–12", min: 9, max: 13 },
  { label: "13+", min: 13, max: Infinity },
];

const TURN_TIME_BINS: readonly NumberBin[] = [
  { label: "<50 ms", min: 0, max: 50 },
  { label: "50–99 ms", min: 50, max: 100 },
  { label: "100–249 ms", min: 100, max: 250 },
  { label: "250–499 ms", min: 250, max: 500 },
  { label: "500–999 ms", min: 500, max: 1000 },
  { label: "1–2 s", min: 1000, max: 2000 },
  { label: "2–5 s", min: 2000, max: 5000 },
  { label: "5 s+", min: 5000, max: Infinity },
];

const MATCH_LENGTH_BINS: readonly NumberBin[] = [
  { label: "0–19", min: 0, max: 20 },
  { label: "20–39", min: 20, max: 40 },
  { label: "40–59", min: 40, max: 60 },
  { label: "60–79", min: 60, max: 80 },
  { label: "80–99", min: 80, max: 100 },
  { label: "100–149", min: 100, max: 150 },
  { label: "150–199", min: 150, max: 200 },
  { label: "200–299", min: 200, max: 300 },
  { label: "300+", min: 300, max: Infinity },
];

const TERMINATIONS: readonly MatchTermination[] = [
  "score",
  "elimination",
  "adjudicated",
  "engine-draw",
  "cap-draw",
  "no-moves",
];

const TERMINATION_LABELS: Record<MatchTermination, string> = {
  score: "Reached win score",
  elimination: "Elimination",
  adjudicated: "Cap · score/material",
  "engine-draw": "Engine draw",
  "cap-draw": "Cap · draw",
  "no-moves": "No legal move",
};

interface ParticipantAccumulator {
  participant: ParticipantId;
  name: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  scoreSum: number;
  scoreDiffSum: number;
  turns: number;
  thinkMsSum: number;
}

function emptyParticipant(
  participant: ParticipantId,
  name: string,
): ParticipantAccumulator {
  return {
    participant,
    name,
    games: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    scoreSum: 0,
    scoreDiffSum: 0,
    turns: 0,
    thinkMsSum: 0,
  };
}

function emptyBinCounts(bins: readonly NumberBin[]): number[] {
  return bins.map(() => 0);
}

function binIndex(bins: readonly NumberBin[], value: number): number {
  for (let index = 0; index < bins.length; index += 1) {
    const bin = bins[index];
    if (!bin) continue;
    if (value >= bin.min && value < bin.max) return index;
  }
  return bins.length - 1;
}

function addToBins(counts: number[], bins: readonly NumberBin[], value: number): void {
  const index = binIndex(bins, value);
  counts[index] = (counts[index] ?? 0) + 1;
}

function histogram(
  bins: readonly NumberBin[],
  counts: readonly number[],
): HistogramBin[] {
  return bins.map((bin, index) => ({ label: bin.label, count: counts[index] ?? 0 }));
}

function safeRate(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 0;
}

function medianFromCounts(counts: ReadonlyMap<number, number>): number {
  let total = 0;
  for (const count of counts.values()) total += count;
  if (total === 0) return 0;
  const sorted = [...counts.entries()].sort((a, b) => a[0] - b[0]);
  const lowerPosition = Math.floor((total - 1) / 2);
  const upperPosition = Math.floor(total / 2);
  let seen = 0;
  let lower: number | null = null;
  let upper: number | null = null;
  for (const [value, count] of sorted) {
    const nextSeen = seen + count;
    if (lower === null && lowerPosition < nextSeen) lower = value;
    if (upper === null && upperPosition < nextSeen) {
      upper = value;
      break;
    }
    seen = nextSeen;
  }
  return ((lower ?? 0) + (upper ?? lower ?? 0)) / 2;
}

function scoreForParticipant(result: ArenaMatchResult, participant: ParticipantId): number {
  return participant === result.topParticipant ? result.scores.top : result.scores.bottom;
}

function otherScoreForParticipant(
  result: ArenaMatchResult,
  participant: ParticipantId,
): number {
  return participant === result.topParticipant ? result.scores.bottom : result.scores.top;
}

/**
 * Running match statistics. Results may arrive out of schedule order; every
 * value here is order-independent.
 */
export class ArenaStatsAccumulator {
  private matches = 0;
  private draws = 0;
  private topWins = 0;
  private bottomWins = 0;
  private readonly participants: Record<ParticipantId, ParticipantAccumulator>;
  private readonly terminationCounts: Record<MatchTermination, number> = {
    score: 0,
    elimination: 0,
    adjudicated: 0,
    "engine-draw": 0,
    "cap-draw": 0,
    "no-moves": 0,
  };
  private topScoreSum = 0;
  private bottomScoreSum = 0;
  private gapSum = 0;
  private maxGap = 0;
  private readonly gapCounts = new Map<number, number>();
  private matchPliesSum = 0;
  private matchPliesMin = Infinity;
  private matchPliesMax = 0;
  private readonly matchPliesCounts = new Map<number, number>();
  private readonly matchLengthBins = emptyBinCounts(MATCH_LENGTH_BINS);
  private roundsSum = 0;
  private durationSum = 0;
  private maxDuration = 0;
  private totalTurns = 0;
  private totalTurnPlies = 0;
  private totalTurnActions = 0;
  private totalTurnThink = 0;
  private totalTurnWall = 0;
  private readonly turnPlyBins = emptyBinCounts(TURN_PLY_BINS);
  private readonly turnTimeBins = emptyBinCounts(TURN_TIME_BINS);
  private totalThink = 0;

  constructor(participantNames: Record<ParticipantId, string>) {
    this.participants = {
      A: emptyParticipant("A", participantNames.A),
      B: emptyParticipant("B", participantNames.B),
    };
  }

  add(result: ArenaMatchResult): void {
    this.matches += 1;
    const a = this.participants.A;
    const b = this.participants.B;
    a.games += 1;
    b.games += 1;

    if (result.winnerParticipant === null) {
      this.draws += 1;
      a.draws += 1;
      b.draws += 1;
    } else {
      const winner = result.winnerParticipant === "A" ? a : b;
      const loser = result.winnerParticipant === "A" ? b : a;
      winner.wins += 1;
      loser.losses += 1;
      if (result.winner === "top") this.topWins += 1;
      else if (result.winner === "bottom") this.bottomWins += 1;
      else this.draws += 1;
    }

    for (const participant of ["A", "B"] as const) {
      const accumulator = this.participants[participant];
      const score = scoreForParticipant(result, participant);
      const otherScore = otherScoreForParticipant(result, participant);
      accumulator.scoreSum += score;
      accumulator.scoreDiffSum += score - otherScore;
    }

    const topScore = result.scores.top;
    const bottomScore = result.scores.bottom;
    this.topScoreSum += topScore;
    this.bottomScoreSum += bottomScore;
    const gap = Math.abs(topScore - bottomScore);
    this.gapSum += gap;
    if (gap > this.maxGap) this.maxGap = gap;
    this.gapCounts.set(gap, (this.gapCounts.get(gap) ?? 0) + 1);

    this.matchPliesSum += result.plies;
    this.roundsSum += result.rounds;
    this.matchPliesMin = Math.min(this.matchPliesMin, result.plies);
    this.matchPliesMax = Math.max(this.matchPliesMax, result.plies);
    this.matchPliesCounts.set(result.plies, (this.matchPliesCounts.get(result.plies) ?? 0) + 1);
    addToBins(this.matchLengthBins, MATCH_LENGTH_BINS, result.plies);

    this.durationSum += result.durationMs;
    if (result.durationMs > this.maxDuration) this.maxDuration = result.durationMs;
    this.totalThink += result.thinkMs;
    this.terminationCounts[result.termination] += 1;

    for (const turn of result.turns) {
      this.totalTurns += 1;
      this.totalTurnPlies += turn.plies;
      this.totalTurnActions += turn.actions;
      this.totalTurnThink += turn.thinkMs;
      this.totalTurnWall += turn.wallMs;
      addToBins(this.turnPlyBins, TURN_PLY_BINS, turn.plies);
      addToBins(this.turnTimeBins, TURN_TIME_BINS, turn.wallMs);
      const participant = this.participants[turn.participant];
      participant.turns += 1;
      participant.thinkMsSum += turn.thinkMs;
    }
  }

  snapshot(): ArenaStatsSnapshot {
    const matches = this.matches;
    const participantStats: ParticipantStats[] = (["A", "B"] as const).map((participant) => {
      const accumulator = this.participants[participant];
      return {
        participant,
        name: accumulator.name,
        games: accumulator.games,
        wins: accumulator.wins,
        losses: accumulator.losses,
        draws: accumulator.draws,
        winRate: safeRate(accumulator.wins, accumulator.games),
        scoreRate: safeRate(accumulator.wins + accumulator.draws * 0.5, accumulator.games),
        averageScore: safeRate(accumulator.scoreSum, accumulator.games),
        averageScoreDiff: safeRate(accumulator.scoreDiffSum, accumulator.games),
        turns: accumulator.turns,
        averageThinkMsPerTurn: safeRate(accumulator.thinkMsSum, accumulator.turns),
      };
    });

    const terminations: TerminationStat[] = TERMINATIONS.map((termination) => {
      const count = this.terminationCounts[termination];
      return {
        termination,
        label: TERMINATION_LABELS[termination],
        count,
        rate: safeRate(count, matches),
      };
    });

    return {
      matches,
      wins: {
        A: this.participants.A.wins,
        B: this.participants.B.wins,
        draws: this.draws,
      },
      winRates: {
        A: safeRate(this.participants.A.wins, matches),
        B: safeRate(this.participants.B.wins, matches),
        draw: safeRate(this.draws, matches),
      },
      sides: {
        top: this.topWins,
        bottom: this.bottomWins,
        draws: this.draws,
      },
      sideRates: {
        top: safeRate(this.topWins, matches),
        bottom: safeRate(this.bottomWins, matches),
        draw: safeRate(this.draws, matches),
      },
      participants: participantStats,
      terminations,
      scores: {
        topAverage: safeRate(this.topScoreSum, matches),
        bottomAverage: safeRate(this.bottomScoreSum, matches),
        averageAbsoluteGap: safeRate(this.gapSum, matches),
        medianAbsoluteGap: medianFromCounts(this.gapCounts),
        maxAbsoluteGap: this.maxGap,
      },
      pointGaps: histogram(GAP_BINS, this.gapBinCounts()),
      matchLength: {
        average: safeRate(this.matchPliesSum, matches),
        median: medianFromCounts(this.matchPliesCounts),
        min: matches > 0 ? this.matchPliesMin : 0,
        max: this.matchPliesMax,
        histogram: histogram(MATCH_LENGTH_BINS, this.matchLengthBins),
      },
      turns: {
        total: this.totalTurns,
        averagePerMatch: safeRate(this.totalTurns, matches),
        averagePlies: safeRate(this.totalTurnPlies, this.totalTurns),
        averageActions: safeRate(this.totalTurnActions, this.totalTurns),
        averageThinkMs: safeRate(this.totalTurnThink, this.totalTurns),
        averageWallMs: safeRate(this.totalTurnWall, this.totalTurns),
        pliesHistogram: histogram(TURN_PLY_BINS, this.turnPlyBins),
        timeHistogram: histogram(TURN_TIME_BINS, this.turnTimeBins),
      },
      time: {
        totalMatchDurationMs: this.durationSum,
        averageMatchDurationMs: safeRate(this.durationSum, matches),
        maxMatchDurationMs: this.maxDuration,
        totalThinkMs: this.totalThink,
        averageThinkMsPerMatch: safeRate(this.totalThink, matches),
        averageThinkMsPerTurn: safeRate(this.totalThink, this.totalTurns),
      },
    };
  }

  private gapBinCounts(): number[] {
    const counts = emptyBinCounts(GAP_BINS);
    for (const [value, count] of this.gapCounts) {
      counts[binIndex(GAP_BINS, value)] =
        (counts[binIndex(GAP_BINS, value)] ?? 0) + count;
    }
    return counts;
  }
}
