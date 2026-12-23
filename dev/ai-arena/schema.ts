import type { EvalWeights } from "../../src/ai.ts";
import type { GameFieldDef, WeightFieldDef } from "./types.ts";

/** Field metadata shared with the browser so the form stays in sync with the config shape. */
export const BOARD_FIELDS: readonly GameFieldDef[] = [
  {
    path: "startingPlayer",
    label: "Starting player",
    kind: "select",
    options: ["bottom", "top"],
    hint: "Which side opens every match.",
  },
  {
    path: "boardSize",
    label: "Board size",
    integer: true,
    min: 2,
    max: 20,
    step: 1,
    hint: "Square board side. The shipped game uses 6.",
    redrawZones: true,
  },
  {
    path: "zones.size",
    label: "Zone size",
    integer: true,
    min: 1,
    max: 20,
    step: 1,
    hint: "Side length in cells of one scoring zone. The shipped game uses 2.",
    redrawZones: true,
  },
  {
    path: "zones.killBonusCap",
    label: "Kill bonus cap",
    integer: true,
    min: 0,
    step: 1,
    hint: "Maximum persistent value increase per destroyed pawn.",
  },
  {
    path: "zones.winScore",
    label: "Win score",
    integer: true,
    min: 1,
    step: 1,
    hint: "Points needed to win at start-of-turn scoring.",
  },
];

export const RULE_FIELDS: readonly GameFieldDef[] = [
  {
    path: "movesPerTurn",
    label: "Pawn moves / turn",
    integer: true,
    min: 0,
    step: 1,
  },
  {
    path: "shiftsPerTurn",
    label: "AP shifts / turn",
    integer: true,
    min: 0,
    step: 1,
  },
  {
    path: "actionsPerTurn",
    label: "Actions / turn",
    integer: true,
    min: 0,
    step: 1,
  },
  {
    path: "apSpawnPerTurn",
    label: "AP spawned / turn",
    integer: true,
    min: 0,
    step: 1,
  },
  {
    path: "apStackCap",
    label: "AP stack cap",
    integer: true,
    min: 1,
    step: 1,
  },
  {
    path: "actionCosts.charge",
    label: "Charge min AP",
    integer: true,
    min: 0,
    step: 1,
  },
  {
    path: "actionCosts.attack",
    label: "Attack min AP",
    integer: true,
    min: 0,
    step: 1,
  },
  {
    path: "actionCosts.split",
    label: "Split AP cost",
    integer: true,
    min: 0,
    step: 1,
  },
  {
    path: "chargeGainPerAp",
    label: "Charges gained / AP",
    integer: true,
    min: 0,
    step: 1,
  },
  {
    path: "attackBonusPerAp",
    label: "Attack bonus / extra AP",
    integer: true,
    min: 0,
    step: 1,
  },
  {
    path: "maxPawnCharges",
    label: "Max pawn charges",
    integer: true,
    min: 1,
    step: 1,
  },
  {
    path: "splitMinCharges",
    label: "Min charges to split",
    integer: true,
    min: 0,
    step: 1,
  },
];

export const WEIGHT_FIELDS: readonly WeightFieldDef[] = [
  { key: "charge", label: "Pawn charge", hint: "Per stored pawn charge." },
  { key: "pawn", label: "Pawn presence", hint: "Per living pawn, regardless of charges." },
  {
    key: "advancement",
    label: "Advancement",
    hint: "Per row advanced from the owner's back rank toward the opponent.",
  },
  {
    key: "centerColumn",
    label: "Central columns",
    hint: "Per step of central-column preference.",
  },
  { key: "score", label: "Scoreboard", hint: "Per point on the scoreboard." },
  {
    key: "zoneControl",
    label: "Zone control",
    hint: "Per point of a zone's value when this side dominates it.",
  },
  {
    key: "zoneCharge",
    label: "Zone charges",
    hint: "Per own pawn charge in a zone, weighted by that zone's current value.",
  },
  { key: "ap", label: "Stored AP", hint: "Per action point sitting in this side's AP stacks." },
];

/** All EvalWeights keys, in the order the config defines them. */
export const WEIGHT_KEYS: readonly (keyof EvalWeights)[] = WEIGHT_FIELDS.map((field) => field.key);
