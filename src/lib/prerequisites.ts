import {
  distinctCourses,
  equivalenceGroups,
  normalizeCode,
  readableName,
  type Course,
} from "./curriculum";

export interface UnlockStats {
  directUnlocks: number;
  futureUnlocks: number;
  advancedDirectUnlocks: number;
  isBottleneck: boolean;
}

export interface PriorityBreakdown {
  obrigatoria: number;
  pendentePeriodoAnterior: number;
  disciplinasFuturasDestravadas: number;
  preRequisitoDiretoAvancado: number;
  gargalo: number;
  periodoAtual: number;
  periodosDeAtraso: number;
  optativaObrigatoria: number;
  complementar: number;
  total: number;
}

function periodOf(course: Course): number {
  return course.period && course.period > 0 ? course.period : 999;
}

/** Codigos marcados pelo aluno, normalizados. */
export function baseCompletedCodes(courses: Course[], markedCodes: Iterable<string>): Set<string> {
  const completed = new Set<string>();
  for (const code of markedCodes) {
    const normalized = normalizeCode(code);
    if (normalized) completed.add(normalized);
  }
  return completed;
}

/** Equivalencias contam como concluidas. */
export function expandCompletedByEquivalence(
  courses: Course[],
  completedCodes: Iterable<string>,
  groups = equivalenceGroups(courses),
): Set<string> {
  const expanded = baseCompletedCodes(courses, completedCodes);
  for (const code of expanded) {
    groups.get(code)?.forEach((member) => expanded.add(member));
  }
  return expanded;
}

export function completionReason(course: Course, rawCompleted: Set<string>): string | null {
  if (rawCompleted.has(normalizeCode(course.code))) return "Marcada como concluída";
  const matched = course.equivalences
    .map(normalizeCode)
    .filter((code) => rawCompleted.has(code))
    .sort();
  if (matched.length) return `Cumprida por equivalência (${matched.join(", ")})`;
  return null;
}

export function missingPrerequisites(course: Course, completed: Set<string>): string[] {
  return course.prerequisites.filter((prereq) => !completed.has(normalizeCode(prereq)));
}

export function isUnlocked(course: Course, completed: Set<string>): boolean {
  return missingPrerequisites(course, completed).length === 0;
}

/** Valida o que foi marcado. Uma equivalência satisfaz requisitos sem criar outra matrícula. */
export function historyWarning(
  courses: Course[],
  marked: ReadonlySet<string>,
  effective = expandCompletedByEquivalence(courses, marked),
): string | null {
  const pending = courses.find(
    (course) => marked.has(normalizeCode(course.code)) && !isUnlocked(course, effective),
  );
  if (!pending) return null;
  const missing = missingPrerequisites(pending, effective).map((code) => {
    const item = courses.find((course) => normalizeCode(course.code) === normalizeCode(code));
    return item ? `${readableName(item.name)} (${code})` : code;
  });
  return `${readableName(pending.name)} (${pending.code}) exige ${missing.join(", ")}. Confira as disciplinas concluídas antes de avançar.`;
}

/** Valida o semestre atual com os créditos reais antes de simular o próximo. */
export function planningHistory(
  courses: Course[],
  completedCodes: Iterable<string>,
  inProgressCodes: string[] = [],
) {
  const groups = equivalenceGroups(courses);
  const marked = baseCompletedCodes(courses, completedCodes);
  const completed = expandCompletedByEquivalence(courses, marked, groups);
  const requested = baseCompletedCodes(courses, inProgressCodes);
  const inProgress = distinctCourses(
    courses.filter((course) => {
      const code = normalizeCode(course.code);
      return requested.has(code) && !completed.has(code);
    }),
    groups,
  );
  const simulated = new Set(inProgress.map((course) => normalizeCode(course.code)));
  const historyError =
    historyWarning(courses, marked, completed) ?? historyWarning(courses, simulated, completed);
  const effective =
    !historyError && simulated.size
      ? expandCompletedByEquivalence(courses, [...marked, ...simulated], groups)
      : completed;
  return { groups, completed, effective, inProgress, historyError };
}

export function availableCourses(courses: Course[], completed: Set<string>): Course[] {
  return courses.filter(
    (course) => !completed.has(normalizeCode(course.code)) && isUnlocked(course, completed),
  );
}

/** Cada marcação em lote usa o histórico anterior ao clique. Uma remoção é atômica. */
export function changeCompleted(
  courses: Course[],
  current: string[],
  codes: string[],
  select: boolean,
): string[] | string {
  const groups = equivalenceGroups(courses);
  const before = expandCompletedByEquivalence(courses, current, groups);
  const next = baseCompletedCodes(courses, current);
  if (select) {
    const requested = new Set(codes.map(normalizeCode));
    const eligible = availableCourses(courses, before).filter((item) =>
      requested.has(normalizeCode(item.code)),
    );
    for (const item of distinctCourses(eligible, groups)) next.add(normalizeCode(item.code));
  } else {
    for (const code of codes) next.delete(normalizeCode(code));
    const after = expandCompletedByEquivalence(courses, next, groups);
    for (const item of courses) {
      if (!next.has(normalizeCode(item.code))) continue;
      const lost = missingPrerequisites(item, after).filter((p) => before.has(normalizeCode(p)));
      if (lost.length) {
        return `Desmarque primeiro ${readableName(item.name)} (${item.code}). A disciplina exige ${lost.join(", ")}.`;
      }
    }
  }
  return [...next];
}

export function blockedCourses(
  courses: Course[],
  completed: Set<string>,
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const course of courses) {
    if (completed.has(normalizeCode(course.code))) continue;
    const missing = missingPrerequisites(course, completed);
    if (missing.length) result[course.code] = missing;
  }
  return result;
}

export function inferCurrentPeriod(courses: Course[], completed: Set<string>): number {
  const completedPeriods = courses
    .filter((c) => completed.has(normalizeCode(c.code)) && c.period > 0)
    .map((c) => c.period);
  if (completedPeriods.length) return Math.max(...completedPeriods) + 1;
  const pendingPeriods = courses.filter((c) => c.period > 0).map((c) => c.period);
  return pendingPeriods.length ? Math.min(...pendingPeriods) : 1;
}

export interface CourseGraphEdge {
  from: string;
  to: string;
  key: string;
}

export interface CourseGraph {
  codes: Set<string>;
  predecessors: Map<string, Set<string>>;
  successors: Map<string, Set<string>>;
  edges: CourseGraphEdge[];
}

export interface RelatedCoursePath {
  selectedCode: string;
  ancestors: Set<string>;
  descendants: Set<string>;
  related: Set<string>;
  ancestorEdges: Set<string>;
  descendantEdges: Set<string>;
}

export function courseGraphEdgeKey(from: string, to: string): string {
  return `${normalizeCode(from)}->${normalizeCode(to)}`;
}

/** Grafo direcionado formado somente pelos pre-requisitos da matriz. */
export function buildCourseGraph(courses: readonly Course[]): CourseGraph {
  const codes = new Set(courses.map((course) => normalizeCode(course.code)).filter(Boolean));
  const predecessors = new Map<string, Set<string>>();
  const successors = new Map<string, Set<string>>();
  const edges: CourseGraphEdge[] = [];
  const seenEdges = new Set<string>();

  for (const code of codes) {
    predecessors.set(code, new Set());
    successors.set(code, new Set());
  }

  for (const course of courses) {
    const to = normalizeCode(course.code);
    if (!codes.has(to)) continue;

    for (const prerequisite of course.prerequisites) {
      const from = normalizeCode(prerequisite);
      if (!codes.has(from)) continue;

      predecessors.get(to)!.add(from);
      successors.get(from)!.add(to);

      const key = courseGraphEdgeKey(from, to);
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);
      edges.push({ from, to, key });
    }
  }

  return { codes, predecessors, successors, edges };
}

interface TraversalResult {
  codes: Set<string>;
  edges: Set<string>;
}

function traverseGraph(
  startCode: string,
  adjacency: Map<string, Set<string>>,
  edgeKey: (current: string, next: string) => string,
): TraversalResult {
  const start = normalizeCode(startCode);
  const visited = new Set<string>([start]);
  const codes = new Set<string>();
  const edges = new Set<string>();
  const stack = [start];

  while (stack.length) {
    const current = stack.pop()!;
    for (const next of adjacency.get(current) ?? []) {
      edges.add(edgeKey(current, next));
      if (visited.has(next)) continue;
      visited.add(next);
      codes.add(next);
      stack.push(next);
    }
  }

  return { codes, edges };
}

function resolveCourseGraph(source: CourseGraph | readonly Course[]): CourseGraph {
  return Array.isArray(source) ? buildCourseGraph(source) : (source as CourseGraph);
}

export function getAncestors(
  courseCode: string,
  source: CourseGraph | readonly Course[],
): Set<string> {
  const graph = resolveCourseGraph(source);
  const selectedCode = normalizeCode(courseCode);
  if (!graph.codes.has(selectedCode)) return new Set();
  return traverseGraph(selectedCode, graph.predecessors, (current, predecessor) =>
    courseGraphEdgeKey(predecessor, current),
  ).codes;
}

export function getDescendants(
  courseCode: string,
  source: CourseGraph | readonly Course[],
): Set<string> {
  const graph = resolveCourseGraph(source);
  const selectedCode = normalizeCode(courseCode);
  if (!graph.codes.has(selectedCode)) return new Set();
  return traverseGraph(selectedCode, graph.successors, courseGraphEdgeKey).codes;
}

export function getDependentCourses(courses: readonly Course[], courseCode: string): Course[] {
  const target = normalizeCode(courseCode);
  return courses
    .filter((candidate) =>
      candidate.prerequisites.some((prerequisite) => normalizeCode(prerequisite) === target),
    )
    .sort((a, b) => periodOf(a) - periodOf(b) || a.code.localeCompare(b.code));
}

export function getRelatedPath(
  courseCode: string,
  source: CourseGraph | readonly Course[],
): RelatedCoursePath | null {
  const graph = resolveCourseGraph(source);
  const selectedCode = normalizeCode(courseCode);
  if (!graph.codes.has(selectedCode)) return null;

  const previous = traverseGraph(selectedCode, graph.predecessors, (current, predecessor) =>
    courseGraphEdgeKey(predecessor, current),
  );
  const future = traverseGraph(selectedCode, graph.successors, courseGraphEdgeKey);

  return {
    selectedCode,
    ancestors: previous.codes,
    descendants: future.codes,
    related: new Set([selectedCode, ...previous.codes, ...future.codes]),
    ancestorEdges: previous.edges,
    descendantEdges: future.edges,
  };
}

export function unlockStatistics(courses: Course[]): Record<string, UnlockStats> {
  const byCode = new Map(courses.map((c) => [normalizeCode(c.code), c]));
  const graph = buildCourseGraph(courses);
  const stats: Record<string, UnlockStats> = {};

  for (const course of courses) {
    const code = normalizeCode(course.code);
    const direct = Array.from(graph.successors.get(code) ?? []).filter((targetCode) => {
      const target = byCode.get(targetCode);
      return target?.kind === "obrigatoria";
    });
    const all = Array.from(getDescendants(code, graph)).filter((targetCode) => {
      const target = byCode.get(targetCode);
      return target?.kind === "obrigatoria";
    });
    const advancedDirect = direct.filter(
      (targetCode) => periodOf(byCode.get(targetCode)!) > periodOf(course),
    );
    stats[course.code] = {
      directUnlocks: direct.length,
      futureUnlocks: all.length,
      advancedDirectUnlocks: advancedDirect.length,
      isBottleneck: all.length >= 3 || direct.length >= 2,
    };
  }
  return stats;
}

/**
 * Formula de prioridade documentada no projeto original.
 */
export function priorityBreakdown(
  courses: Course[],
  completed: Set<string>,
  currentPeriod: number,
): Record<string, PriorityBreakdown> {
  const stats = unlockStatistics(courses);
  const result: Record<string, PriorityBreakdown> = {};

  for (const course of courses) {
    const s = stats[course.code] ?? {
      directUnlocks: 0,
      futureUnlocks: 0,
      advancedDirectUnlocks: 0,
      isBottleneck: false,
    };
    const period = periodOf(course);
    const isLate =
      course.period > 0 &&
      course.period < currentPeriod &&
      !completed.has(normalizeCode(course.code));
    const delay = isLate ? Math.max(0, currentPeriod - period) : 0;

    const components: PriorityBreakdown = {
      obrigatoria: course.kind === "obrigatoria" ? 1000 : 0,
      pendentePeriodoAnterior: isLate ? 500 : 0,
      disciplinasFuturasDestravadas: 100 * s.futureUnlocks,
      preRequisitoDiretoAvancado: s.advancedDirectUnlocks ? 300 : 0,
      gargalo: s.isBottleneck ? 200 : 0,
      periodoAtual: course.period === currentPeriod ? 100 : 0,
      periodosDeAtraso: 75 * delay,
      optativaObrigatoria: course.kind === "optativa_obrigatoria" ? 50 : 0,
      complementar: course.kind === "complementar" ? 10 : 0,
      total: 0,
    };
    components.total =
      components.obrigatoria +
      components.pendentePeriodoAnterior +
      components.disciplinasFuturasDestravadas +
      components.preRequisitoDiretoAvancado +
      components.gargalo +
      components.periodoAtual +
      components.periodosDeAtraso +
      components.optativaObrigatoria +
      components.complementar;
    result[course.code] = components;
  }
  return result;
}

export function recommendationReason(course: Course, c: PriorityBreakdown): string {
  const reasons: string[] = [];
  if (c.obrigatoria) reasons.push("disciplina obrigatória");
  if (c.pendentePeriodoAnterior) reasons.push("pendente de período anterior");
  if (c.disciplinasFuturasDestravadas) {
    const count = c.disciplinasFuturasDestravadas / 100;
    reasons.push(
      `faz parte da cadeia de pré-requisitos de ${count} ${count === 1 ? "obrigatória" : "obrigatórias"}`,
    );
  }
  if (c.preRequisitoDiretoAvancado) reasons.push("pré-requisito direto de disciplina avançada");
  if (c.gargalo) reasons.push("gargalo na cadeia curricular");
  if (c.periodoAtual) reasons.push("está no período recomendado atual");
  if (c.periodosDeAtraso) reasons.push(`atrasada em ${c.periodosDeAtraso / 75} período(s)`);
  if (course.kind === "optativa_obrigatoria")
    reasons.push("ajuda a completar optativas obrigatórias");
  if (course.kind === "complementar") reasons.push("preenche atividades complementares");
  return reasons.length
    ? reasons.join(", ")
    : "selecionada pela melhor combinação de prioridade e restrições";
}
