import type { Course } from "./curriculum";
import { normalizeCode } from "./curriculum";
import {
  availableCourses,
  baseCompletedCodes,
  blockedCourses,
  expandCompletedByEquivalence,
  inferCurrentPeriod,
  priorityBreakdown,
  recommendationReason,
  unlockStatistics,
  type PriorityBreakdown,
} from "./prerequisites";
import { solveLpRelaxation } from "./simplex";

export const MIN_COURSES = 4;
export const MAX_COURSES = 7;

export function getMaxCourses(courseId?: string): number {
  return courseId === "engenharia-computacao" ? 8 : MAX_COURSES;
}

/** Limite de segurança da busca; ao ser atingido, a otimalidade não é garantida. */
const NODE_LIMIT = 300000;
const BOUND_TOLERANCE = 1e-9;

export interface SolverOptions {
  desiredCourses: number;
  includeElectives: boolean;
  electiveCount: number;
  currentPeriod: number;
  excludedCodes: string[];
}

export type SolverStatus = "otimo" | "aproximacao" | "inviavel" | "sem_candidatas";

export interface SolverStats {
  visitedNodes: number;
  prunedByAvailability: number;
  prunedByComposition: number;
  prunedByBound: number;
  lpRelaxationsSolved: number;
  simplexIterations: number;
}

export interface Solution {
  status: SolverStatus;
  message: string;
  selected: Course[];
  totalHours: number;
  totalPriority: number;
  reasons: Record<string, string>;
  priorities: Record<string, PriorityBreakdown>;
  candidates: Course[];
  blocked: Record<string, string[]>;
  excludedCodes: string[];
  currentPeriod: number;
  options: SolverOptions;
  maxCourses: number;
  stats: SolverStats;
}

export interface CompositionTargets {
  electiveTarget: number;
  obligatoryTarget: number;
}

interface Context {
  candidates: Course[];
  priorities: Record<string, PriorityBreakdown>;
  blocked: Record<string, string[]>;
  currentPeriod: number;
  excluded: string[];
}

function emptyStats(): SolverStats {
  return {
    visitedNodes: 0,
    prunedByAvailability: 0,
    prunedByComposition: 0,
    prunedByBound: 0,
    lpRelaxationsSolved: 0,
    simplexIterations: 0,
  };
}

export function isElective(course: Course): boolean {
  return course.kind !== "obrigatoria";
}

export function getCompositionTargets(options: SolverOptions): CompositionTargets {
  const electiveTarget = options.includeElectives ? options.electiveCount : 0;
  return {
    electiveTarget,
    obligatoryTarget: options.desiredCourses - electiveTarget,
  };
}

export function buildContext(
  courses: Course[],
  completedCodes: Iterable<string>,
  options: SolverOptions,
): Context {
  const raw = baseCompletedCodes(courses, completedCodes);
  const effectiveCompleted = expandCompletedByEquivalence(courses, raw);
  const currentPeriod = options.currentPeriod || inferCurrentPeriod(courses, effectiveCompleted);
  const priorities = priorityBreakdown(courses, effectiveCompleted, currentPeriod);
  const blocked = blockedCourses(courses, effectiveCompleted);
  const unlocks = unlockStatistics(courses);
  const excluded = options.excludedCodes.map(normalizeCode).filter(Boolean);
  const excludedSet = new Set(excluded);

  let candidates = availableCourses(courses, effectiveCompleted);
  if (!options.includeElectives) {
    candidates = candidates.filter((course) => !isElective(course));
  }
  candidates = candidates.filter((course) => !excludedSet.has(normalizeCode(course.code)));

  candidates = [...candidates].sort((a, b) => {
    const priorityA = priorities[a.code]?.total ?? 0;
    const priorityB = priorities[b.code]?.total ?? 0;
    if (priorityA !== priorityB) return priorityB - priorityA;

    const periodA = normalizedPeriod(a);
    const periodB = normalizedPeriod(b);
    if (periodA !== periodB) return periodA - periodB;

    const unlocksA = unlocks[a.code]?.futureUnlocks ?? 0;
    const unlocksB = unlocks[b.code]?.futureUnlocks ?? 0;
    if (unlocksA !== unlocksB) return unlocksB - unlocksA;

    const codeOrder = normalizeCode(a.code).localeCompare(normalizeCode(b.code));
    if (codeOrder !== 0) return codeOrder;
    return a.name.localeCompare(b.name, "pt-BR");
  });

  return { candidates, priorities, blocked, currentPeriod, excluded };
}

function baseSolution(
  ctx: Context,
  options: SolverOptions,
  stats: SolverStats,
  maxCourses: number,
): Solution {
  return {
    status: "inviavel",
    message: "",
    selected: [],
    totalHours: 0,
    totalPriority: 0,
    reasons: {},
    priorities: ctx.priorities,
    candidates: ctx.candidates,
    blocked: ctx.blocked,
    excludedCodes: ctx.excluded,
    currentPeriod: ctx.currentPeriod,
    options,
    maxCourses,
    stats,
  };
}

function normalizedPeriod(course: Course): number {
  return course.period > 0 ? course.period : 999;
}

function finalize(solution: Solution, selectedCourses: Course[]): Solution {
  const sorted = [...selectedCourses].sort((a, b) => {
    const periodDifference = normalizedPeriod(a) - normalizedPeriod(b);
    if (periodDifference !== 0) return periodDifference;

    const priorityA = solution.priorities[a.code]?.total ?? 0;
    const priorityB = solution.priorities[b.code]?.total ?? 0;
    if (priorityA !== priorityB) return priorityB - priorityA;

    const codeOrder = normalizeCode(a.code).localeCompare(normalizeCode(b.code));
    if (codeOrder !== 0) return codeOrder;
    return a.name.localeCompare(b.name, "pt-BR");
  });

  solution.selected = sorted;
  // A carga horária é calculada somente depois da escolha e é apenas informativa.
  solution.totalHours = sorted.reduce((total, course) => total + course.hours, 0);
  solution.totalPriority = sorted.reduce(
    (total, course) => total + (solution.priorities[course.code]?.total ?? 0),
    0,
  );
  solution.reasons = Object.fromEntries(
    sorted.map((course) => [
      course.code,
      recommendationReason(course, solution.priorities[course.code] as PriorityBreakdown),
    ]),
  );
  return solution;
}

export function validateOptions(options: SolverOptions, courseId?: string): string | null {
  const maxCourses = getMaxCourses(courseId);
  if (
    !Number.isInteger(options.desiredCourses) ||
    options.desiredCourses < MIN_COURSES ||
    options.desiredCourses > maxCourses
  ) {
    return (
      "A quantidade de disciplinas deve ser um número inteiro entre " +
      MIN_COURSES +
      " e " +
      maxCourses +
      "."
    );
  }

  if (
    options.includeElectives &&
    (!Number.isInteger(options.electiveCount) ||
      options.electiveCount < 1 ||
      options.electiveCount > options.desiredCourses)
  ) {
    return "A quantidade de optativas deve ficar entre 1 e o total de disciplinas.";
  }

  return null;
}

/**
 * Limite superior otimista do subproblema restante.
 *
 * O Simplex considera apenas quantidade de vagas, cotas restantes e 0 <= x <= 1.
 * A composição inteira e exata continua sendo responsabilidade do CSP.
 */
function lpUpperBound(
  remaining: Course[],
  priorities: Record<string, PriorityBreakdown>,
  remainingSlots: number,
  remainingElectiveSlots: number,
  remainingObligatorySlots: number,
  stats: SolverStats,
): number {
  if (!remaining.length || remainingSlots <= 0) return 0;

  const objective = remaining.map((course) => priorities[course.code]?.total ?? 0);
  const constraints: number[][] = [
    remaining.map(() => 1),
    remaining.map((course) => (isElective(course) ? 1 : 0)),
    remaining.map((course) => (isElective(course) ? 0 : 1)),
  ];
  const limits = [remainingSlots, remainingElectiveSlots, remainingObligatorySlots];

  remaining.forEach((_, index) => {
    constraints.push(remaining.map((__, candidateIndex) => (candidateIndex === index ? 1 : 0)));
    limits.push(1);
  });

  const result = solveLpRelaxation(objective, constraints, limits);
  stats.lpRelaxationsSolved += 1;
  stats.simplexIterations += result.iterations;

  return result.status === "optimal" ? result.objectiveValue : Infinity;
}

function compositionDescription(obligatory: number, electives: number): string {
  const obligatoryLabel = obligatory === 1 ? "obrigatória" : "obrigatórias";
  const electiveLabel = electives === 1 ? "optativa/complementar" : "optativas/complementares";
  return obligatory + " " + obligatoryLabel + " e " + electives + " " + electiveLabel;
}

function selectionTieKey(selected: Course[]): {
  periodScore: number;
  codes: string;
  names: string;
} {
  return {
    periodScore: selected.reduce((total, course) => total + normalizedPeriod(course), 0),
    codes: selected
      .map((course) => normalizeCode(course.code))
      .sort()
      .join("|"),
    names: selected
      .map((course) => course.name)
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .join("|"),
  };
}

function isBetterSelection(
  candidate: Course[],
  candidatePriority: number,
  best: Course[] | null,
  bestPriority: number,
): boolean {
  if (best === null || candidatePriority > bestPriority) return true;
  if (candidatePriority < bestPriority) return false;

  const candidateKey = selectionTieKey(candidate);
  const bestKey = selectionTieKey(best);
  if (candidateKey.periodScore !== bestKey.periodScore) {
    return candidateKey.periodScore < bestKey.periodScore;
  }

  const codeOrder = candidateKey.codes.localeCompare(bestKey.codes);
  if (codeOrder !== 0) return codeOrder < 0;
  return candidateKey.names.localeCompare(bestKey.names, "pt-BR") < 0;
}

/** CSP + backtracking + Branch and Bound com limite superior calculado pelo Simplex. */
export function solveCsp(
  courses: Course[],
  completed: Iterable<string>,
  options: SolverOptions,
  courseId?: string,
): Solution {
  const stats = emptyStats();
  const ctx = buildContext(courses, completed, options);
  const solution = baseSolution(ctx, options, stats, getMaxCourses(courseId));
  const warning = validateOptions(options, courseId);

  if (warning) {
    solution.status = "inviavel";
    solution.message = warning;
    return solution;
  }

  const { electiveTarget, obligatoryTarget } = getCompositionTargets(options);
  const candidates = ctx.candidates;
  const availableObligatory = candidates.filter((course) => !isElective(course)).length;
  const availableElectives = candidates.filter(isElective).length;
  const requestedComposition = compositionDescription(obligatoryTarget, electiveTarget);

  if (!candidates.length) {
    solution.status = "sem_candidatas";
    solution.message =
      "Não há disciplinas desbloqueadas disponíveis para montar uma grade com " +
      requestedComposition +
      ".";
    return solution;
  }

  if (
    availableObligatory < obligatoryTarget ||
    availableElectives < electiveTarget ||
    candidates.length < options.desiredCourses
  ) {
    solution.status = "inviavel";
    solution.message =
      "Não existem disciplinas disponíveis suficientes para montar uma grade com " +
      requestedComposition +
      ". Disponíveis agora: " +
      availableObligatory +
      " obrigatórias e " +
      availableElectives +
      " optativas/complementares.";
    return solution;
  }

  const priorities = ctx.priorities;
  let best: Course[] | null = null;
  let bestPriority = -Infinity;
  let hitNodeLimit = false;

  const suffixObligatory = new Array<number>(candidates.length + 1).fill(0);
  const suffixElectives = new Array<number>(candidates.length + 1).fill(0);

  for (let index = candidates.length - 1; index >= 0; index -= 1) {
    const course = candidates[index] as Course;
    suffixObligatory[index] =
      (suffixObligatory[index + 1] as number) + (isElective(course) ? 0 : 1);
    suffixElectives[index] = (suffixElectives[index + 1] as number) + (isElective(course) ? 1 : 0);
  }

  function search(
    index: number,
    selected: Course[],
    priority: number,
    selectedObligatory: number,
    selectedElectives: number,
  ): void {
    if (stats.visitedNodes >= NODE_LIMIT) {
      hitNodeLimit = true;
      return;
    }
    stats.visitedNodes += 1;

    if (
      selected.length > options.desiredCourses ||
      selectedObligatory > obligatoryTarget ||
      selectedElectives > electiveTarget
    ) {
      stats.prunedByComposition += 1;
      return;
    }

    if (selected.length === options.desiredCourses) {
      if (
        selectedObligatory === obligatoryTarget &&
        selectedElectives === electiveTarget &&
        isBetterSelection(selected, priority, best, bestPriority)
      ) {
        best = [...selected];
        bestPriority = priority;
      }
      return;
    }

    if (index >= candidates.length) return;

    const remainingSlots = options.desiredCourses - selected.length;
    const obligatoryNeeded = obligatoryTarget - selectedObligatory;
    const electivesNeeded = electiveTarget - selectedElectives;
    const remainingObligatory = suffixObligatory[index] as number;
    const remainingElectives = suffixElectives[index] as number;
    const totalRemaining = remainingObligatory + remainingElectives;

    if (
      obligatoryNeeded < 0 ||
      electivesNeeded < 0 ||
      remainingObligatory < obligatoryNeeded ||
      remainingElectives < electivesNeeded ||
      totalRemaining < remainingSlots
    ) {
      stats.prunedByAvailability += 1;
      return;
    }

    const bound = lpUpperBound(
      candidates.slice(index),
      priorities,
      remainingSlots,
      electivesNeeded,
      obligatoryNeeded,
      stats,
    );
    // Em empate de prioridade ainda precisamos explorar para aplicar o desempate determinístico.
    if (best !== null && priority + bound < bestPriority - BOUND_TOLERANCE) {
      stats.prunedByBound += 1;
      return;
    }

    const course = candidates[index] as Course;
    const elective = isElective(course);
    const typeStillNeeded = elective
      ? selectedElectives < electiveTarget
      : selectedObligatory < obligatoryTarget;

    if (typeStillNeeded) {
      selected.push(course);
      search(
        index + 1,
        selected,
        priority + (priorities[course.code]?.total ?? 0),
        selectedObligatory + (elective ? 0 : 1),
        selectedElectives + (elective ? 1 : 0),
      );
      selected.pop();
    } else {
      stats.prunedByComposition += 1;
    }

    search(index + 1, selected, priority, selectedObligatory, selectedElectives);
  }

  search(0, [], 0, 0, 0);

  if (best === null) {
    solution.status = hitNodeLimit ? "aproximacao" : "inviavel";
    solution.message = hitNodeLimit
      ? "A busca atingiu o limite de segurança antes de encontrar uma grade completa. Nenhum resultado parcial foi retornado."
      : "Não foi possível montar uma grade com " +
        requestedComposition +
        " disponíveis. Tente reduzir a quantidade solicitada, alterar a quantidade de optativas ou revisar as disciplinas concluídas e excluídas.";
    return solution;
  }

  solution.status = hitNodeLimit ? "aproximacao" : "otimo";
  solution.message = hitNodeLimit
    ? "A busca atingiu o limite de segurança e retornou a melhor grade completa encontrada, com a composição exata solicitada."
    : "Otimização realizada com CSP + Branch and Bound, volte ao fluxograma para melhor visualização! ";
  return finalize(solution, best);
}
