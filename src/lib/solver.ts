import type { Course } from "./curriculum";
import { distinctCourses, normalizeCode } from "./curriculum";
import {
  availableCourses,
  blockedCourses,
  expandCompletedByEquivalence,
  planningHistory,
  priorityBreakdown,
  recommendationReason,
  type PriorityBreakdown,
} from "./prerequisites";

export const MIN_COURSES = 4;
export const MAX_COURSES = 7;

export function getMaxCourses(courseId?: string): number {
  return courseId === "engenharia-computacao" ? 8 : MAX_COURSES;
}

/** Limite de segurança da busca; ao ser atingido, a otimalidade não é garantida. */
const NODE_LIMIT = 300000;

export interface SolverOptions {
  inProgressCodes?: string[];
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
  prunedByBound: number;
}

export interface Solution {
  inProgress: Course[];
  status: SolverStatus;
  message: string;
  selected: Course[];
  newlyUnlocked: Course[];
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

function emptyStats(): SolverStats {
  return {
    visitedNodes: 0,
    prunedByAvailability: 0,
    prunedByBound: 0,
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

export function checkPlan(
  courses: Course[],
  completedCodes: Iterable<string>,
  options: SolverOptions,
  courseId?: string,
) {
  const history = planningHistory(courses, completedCodes, options.inProgressCodes);
  const { groups, effective, historyError } = history;
  const eligible = availableCourses(courses, effective);
  const available = distinctCourses(
    eligible.sort(
      (a, b) =>
        normalizedPeriod(a) - normalizedPeriod(b) ||
        normalizeCode(a.code).localeCompare(normalizeCode(b.code)),
    ),
    groups,
  );
  const excluded = options.excludedCodes.map(normalizeCode).filter(Boolean);
  const excludedSet = expandCompletedByEquivalence(courses, excluded, groups);
  const candidates = available.filter(
    (course) =>
      (options.includeElectives || !isElective(course)) &&
      !excludedSet.has(normalizeCode(course.code)),
  );
  const inputError = historyError ?? validateOptions(options, courseId);
  const warning = inputError ?? compositionWarning(candidates, options);
  return { ...history, available, candidates, excluded, inputError, warning };
}

export function buildContext(
  courses: Course[],
  completedCodes: Iterable<string>,
  options: SolverOptions,
  courseId?: string,
) {
  const plan = checkPlan(courses, completedCodes, options, courseId);
  const currentPeriod = options.currentPeriod;
  const priorities = plan.warning ? {} : priorityBreakdown(courses, plan.effective, currentPeriod);
  const blocked = blockedCourses(courses, plan.effective);
  const candidates = [...plan.candidates].sort(
    (a, b) =>
      (priorities[b.code]?.total ?? 0) - (priorities[a.code]?.total ?? 0) ||
      normalizedPeriod(a) - normalizedPeriod(b) ||
      normalizeCode(a.code).localeCompare(normalizeCode(b.code)) ||
      a.name.localeCompare(b.name, "pt-BR"),
  );
  return { ...plan, candidates, priorities, blocked, currentPeriod };
}

type Context = ReturnType<typeof buildContext>;

function baseSolution(
  ctx: Context,
  options: SolverOptions,
  stats: SolverStats,
  maxCourses: number,
): Solution {
  return {
    status: "inviavel",
    inProgress: ctx.inProgress,
    message: "",
    selected: [],
    newlyUnlocked: [],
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

  if (!options.includeElectives && options.electiveCount !== 0) {
    return "Desative a cota de optativas ou inclua optativas na grade.";
  }
  if (!Number.isInteger(options.currentPeriod) || options.currentPeriod < 1) {
    return "Informe um período inteiro a partir de 1.";
  }
  return null;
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

/** Recebe apenas candidatas distintas, já filtradas pelo histórico e pelas exclusões. */
export function compositionWarning(candidates: Course[], options: SolverOptions): string | null {
  const { obligatoryTarget, electiveTarget } = getCompositionTargets(options);
  const electives = candidates.filter(isElective).length;
  const obligatory = candidates.length - electives;
  if (obligatory >= obligatoryTarget && electives >= electiveTarget) return null;
  return `A grade pede ${compositionDescription(obligatoryTarget, electiveTarget)}. Há ${compositionDescription(obligatory, electives)} disponíveis. Revise a composição ou as exclusões.`;
}

interface UnlockTarget {
  course: Course;
  required: Course[];
  equivalent: Course | undefined;
}

/** Só os requisitos já disponíveis podem ser cursados no semestre que estamos montando. */
function unlockTargets(courses: Course[], ctx: Context): UnlockTarget[] {
  const byCode = new Map<string, Course>();
  for (const candidate of ctx.candidates) {
    const code = normalizeCode(candidate.code);
    for (const alias of ctx.groups.get(code) ?? [code]) byCode.set(alias, candidate);
  }
  const targets: UnlockTarget[] = [];
  for (const course of courses) {
    const missing = ctx.blocked[course.code];
    if (isElective(course) || !missing) continue;
    const required = missing.map((code) => byCode.get(normalizeCode(code)));
    if (required.every((item): item is Course => item !== undefined)) {
      targets.push({
        course,
        required: [...new Set(required)],
        equivalent: byCode.get(normalizeCode(course.code)),
      });
    }
  }
  return targets;
}

/** CSP com Branch and Bound. Primeiro maximiza liberações imediatas e depois a prioridade. */
export function solveCsp(
  courses: Course[],
  completed: Iterable<string>,
  options: SolverOptions,
  courseId?: string,
): Solution {
  const stats = emptyStats();
  const ctx = buildContext(courses, completed, options, courseId);
  const solution = baseSolution(ctx, options, stats, getMaxCourses(courseId));
  if (ctx.warning) {
    if (!ctx.inputError && !ctx.candidates.length) solution.status = "sem_candidatas";
    solution.message = ctx.warning;
    return solution;
  }

  const { electiveTarget, obligatoryTarget } = getCompositionTargets(options);
  const targets = unlockTargets(courses, ctx);
  const selected = new Set<Course>();
  const skipped = new Set<Course>();
  let best: Course[] = [];
  let bestPriority = -Infinity;
  let hitNodeLimit = false;

  function search(remainingObligatory: number, remainingElectives: number): void {
    if (stats.visitedNodes >= NODE_LIMIT) {
      hitNodeLimit = true;
      return;
    }
    stats.visitedNodes++;

    // Cada alvo precisa caber nas vagas restantes. A soma é um limite superior,
    // pois alvos diferentes podem disputar as mesmas vagas.
    const reachable = targets.filter(({ required, equivalent }) => {
      if (equivalent && selected.has(equivalent)) return false;
      let mandatory = 0,
        electives = 0;
      for (const item of required) {
        if (skipped.has(item)) return false;
        if (selected.has(item)) continue;
        if (isElective(item)) electives++;
        else mandatory++;
      }
      return mandatory <= remainingObligatory && electives <= remainingElectives;
    });
    if (reachable.length < solution.newlyUnlocked.length) {
      stats.prunedByBound++;
      return;
    }

    // Com as cotas independentes, as primeiras candidatas de cada tipo maximizam
    // a pontuação deste ramo, já na ordem de desempate. A grade é sempre inteira.
    const filled = new Set(selected);
    let mandatory = remainingObligatory,
      electives = remainingElectives;
    for (const item of ctx.candidates) {
      if (!mandatory && !electives) break;
      if (selected.has(item) || skipped.has(item)) continue;
      if (isElective(item)) {
        if (!electives) continue;
        electives--;
      } else {
        if (!mandatory) continue;
        mandatory--;
      }
      filled.add(item);
    }
    if (mandatory || electives) {
      stats.prunedByAvailability++;
      return;
    }
    const grade = [...filled];
    const priority = grade.reduce((sum, c) => sum + ctx.priorities[c.code]!.total, 0);
    const winsTie = isBetterSelection(grade, priority, best, bestPriority);
    if (reachable.length === solution.newlyUnlocked.length && !winsTie) {
      stats.prunedByBound++;
      return;
    }
    const unlocked = reachable.filter(
      ({ required, equivalent }) =>
        !(equivalent && filled.has(equivalent)) && required.every((item) => filled.has(item)),
    );
    if (
      unlocked.length > solution.newlyUnlocked.length ||
      (unlocked.length === solution.newlyUnlocked.length && winsTie)
    ) {
      best = grade;
      bestPriority = priority;
      solution.newlyUnlocked = unlocked.map((t) => t.course);
    }
    if (unlocked.length === reachable.length) {
      stats.prunedByBound++;
      return;
    }

    // Para ganhar uma liberação ausente nesta grade, alguma dessas decisões precisa mudar.
    const unmet = reachable.find((target) => !unlocked.includes(target))!;
    const next = unmet.required.find((item) => !filled.has(item)) ?? unmet.equivalent!;
    const elective = isElective(next);
    selected.add(next);
    search(remainingObligatory - (elective ? 0 : 1), remainingElectives - (elective ? 1 : 0));
    selected.delete(next);
    if (hitNodeLimit) return;
    skipped.add(next);
    search(remainingObligatory, remainingElectives);
    skipped.delete(next);
  }

  search(obligatoryTarget, electiveTarget);
  solution.status = hitNodeLimit ? "aproximacao" : "otimo";
  solution.message = hitNodeLimit
    ? "A busca atingiu o limite de segurança e retornou a melhor grade completa encontrada."
    : "A grade maximiza as novas obrigatórias liberadas e usa a prioridade para desempatar.";
  return finalize(solution, best);
}
