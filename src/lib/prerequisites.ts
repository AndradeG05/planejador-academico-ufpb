import { normalizeCode, type Course } from "./curriculum";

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

function equivalenceMap(courses: Course[]): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const course of courses) {
    const codes = new Set<string>([
      normalizeCode(course.code),
      ...course.equivalences.map(normalizeCode).filter(Boolean),
    ]);
    for (const code of codes) {
      const existing = map.get(code) ?? new Set<string>();
      codes.forEach((c) => existing.add(c));
      map.set(code, existing);
    }
  }
  return map;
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
): Set<string> {
  const expanded = new Set<string>();
  for (const code of completedCodes) {
    const normalized = normalizeCode(code);
    if (normalized) expanded.add(normalized);
  }
  const map = equivalenceMap(courses);
  let changed = true;
  while (changed) {
    changed = false;
    for (const code of Array.from(expanded)) {
      for (const related of map.get(code) ?? []) {
        if (!expanded.has(related)) {
          expanded.add(related);
          changed = true;
        }
      }
    }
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

export function availableCourses(courses: Course[], completed: Set<string>): Course[] {
  return courses.filter(
    (course) => !completed.has(normalizeCode(course.code)) && isUnlocked(course, completed),
  );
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
  if (c.disciplinasFuturasDestravadas)
    reasons.push(`destrava ${c.disciplinasFuturasDestravadas / 100} disciplina(s) futura(s)`);
  if (c.preRequisitoDiretoAvancado) reasons.push("pré-requisito direto de disciplina avançada");
  if (c.gargalo) reasons.push("gargalo na cadeia curricular");
  if (c.periodoAtual) reasons.push("está no período recomendado atual");
  if (c.periodosDeAtraso) reasons.push(`atrasada em ${c.periodosDeAtraso / 75} período(s)`);
  if (course.kind === "optativa_obrigatoria")
    reasons.push("ajuda a completar optativas obrigatórias");
  if (course.kind === "complementar") reasons.push("preenche atividades complementares");
  return reasons.length
    ? reasons.join("; ")
    : "selecionada pela melhor combinação de prioridade e restrições";
}
