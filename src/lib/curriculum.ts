export type CourseKind = "obrigatoria" | "optativa_obrigatoria" | "complementar";

export interface Course {
  code: string;
  name: string;
  /** 0 = optativas/complementares sem periodo recomendado */
  period: number;
  hours: number;
  kind: CourseKind | string;
  prerequisites: string[];
  equivalences: string[];
  /** Vazio na matriz fornecida: nao ha horarios informados. */
  schedule: string;
}

export interface CurriculumInfo {
  readonly university: string;
  readonly course: string;
  readonly curriculumCode: string;
  readonly effectiveFrom: string;
  readonly recommendedPeriods: number;
  readonly minimumTotalHours: number;
  readonly minimumElectiveHours: number;
  readonly minimumFlexibleHours: number;
  readonly officialSource?: string;
  readonly dataNotes?: string;
}

export interface DegreeProgress {
  obligatoryDone: number;
  obligatoryRequired: number;
  obligatoryCountDone: number;
  obligatoryCountTotal: number;
  electiveDone: number;
  electiveRequired: number;
  flexibleDone: number;
  flexibleRequired: number;
  integralizedHours: number;
  totalCompletedHours: number;
  minimumTotalHours: number;
  percent: number;
}

export const KIND_LABELS: Record<string, string> = {
  obrigatoria: "Obrigatória",
  optativa_obrigatoria: "Optativa obrigatória",
  complementar: "Complementar",
};

export function normalizeCode(code: string): string {
  return (code ?? "").trim().toUpperCase();
}

/** Todos os códigos de uma mesma equivalência compartilham o mesmo conjunto. */
export function equivalenceGroups(courses: readonly Course[]): Map<string, Set<string>> {
  const groups = new Map<string, Set<string>>();
  for (const course of courses) {
    const codes = [course.code, ...course.equivalences].map(normalizeCode).filter(Boolean);
    const group = new Set(codes);
    for (const code of codes) {
      groups.get(code)?.forEach((member) => group.add(member));
    }
    for (const code of group) groups.set(code, group);
  }
  return groups;
}

export function distinctCourses(
  courses: readonly Course[],
  groups = equivalenceGroups(courses),
): Course[] {
  const seen = new Set<Set<string>>();
  return courses.filter((course) => {
    const group = groups.get(normalizeCode(course.code));
    if (!group) return true;
    if (seen.has(group)) return false;
    seen.add(group);
    return true;
  });
}

const LOWER_WORDS = new Set([
  "a",
  "à",
  "às",
  "ao",
  "aos",
  "e",
  "o",
  "as",
  "os",
  "da",
  "de",
  "do",
  "das",
  "dos",
  "em",
  "para",
  "por",
  "com",
  "no",
  "na",
  "nos",
  "nas",
]);

const DIACRITIC_WORDS: Record<string, string> = {
  algebra: "álgebra",
  analise: "análise",
  analitica: "analítica",
  automatos: "autômatos",
  calculo: "cálculo",
  ciencia: "ciência",
  cientifico: "científico",
  computacao: "computação",
  conclusao: "conclusão",
  eletronica: "eletrônica",
  equacoes: "equações",
  especificacao: "especificação",
  estagio: "estágio",
  estatistica: "estatística",
  financas: "finanças",
  gerencia: "gerência",
  inferencia: "inferência",
  informacao: "informação",
  inteligencia: "inteligência",
  introducao: "introdução",
  laboratorio: "laboratório",
  lingua: "língua",
  logica: "lógica",
  logicos: "lógicos",
  maquina: "máquina",
  matematica: "matemática",
  matematicos: "matemáticos",
  metodos: "métodos",
  mineracao: "mineração",
  nao: "não",
  numerico: "numérico",
  numericos: "numéricos",
  ordinarias: "ordinárias",
  otimizacao: "otimização",
  programacao: "programação",
  recomendacao: "recomendação",
  recuperacao: "recuperação",
  robotica: "robótica",
  series: "séries",
  topicos: "tópicos",
  visualizacao: "visualização",
};

/** Capitalização legível e restauração de acentuação acadêmica sem alterar dados originais. */
export function readableName(name: string): string {
  return name
    .toLocaleLowerCase("pt-BR")
    .split(/(\s+|-)/)
    .map((token, index) => {
      if (!/[\p{L}\p{N}]/u.test(token)) return token;
      const restored = DIACRITIC_WORDS[token] ?? token;
      if (index > 0 && LOWER_WORDS.has(restored)) return restored;
      if (restored.length <= 4 && /^[ivx]+$/.test(restored)) return restored.toUpperCase();
      return restored.charAt(0).toLocaleUpperCase("pt-BR") + restored.slice(1);
    })
    .join("");
}

export function shortName(name: string, max = 42): string {
  const readable = readableName(name);
  return readable.length > max ? `${readable.slice(0, max - 1).trimEnd()}…` : readable;
}

export function formatHours(hours: number): string {
  return `${hours}h`;
}

export function computeDegreeProgress(
  courses: readonly Course[],
  completed: ReadonlySet<string>,
  info: CurriculumInfo,
): DegreeProgress {
  let obligatoryDone = 0;
  let obligatoryRequired = 0;
  let obligatoryCountDone = 0;
  let obligatoryCountTotal = 0;
  let electiveDone = 0;
  let flexibleDone = 0;

  for (const course of distinctCourses(courses)) {
    const isDone = completed.has(normalizeCode(course.code));
    if (course.kind === "obrigatoria") {
      obligatoryRequired += course.hours;
      obligatoryCountTotal += 1;
      if (isDone) {
        obligatoryDone += course.hours;
        obligatoryCountDone += 1;
      }
    } else if (course.kind === "complementar") {
      if (isDone) flexibleDone += course.hours;
    } else if (isDone) {
      electiveDone += course.hours;
    }
  }

  const electiveRequired = info.minimumElectiveHours;
  const flexibleRequired = info.minimumFlexibleHours;
  const totalCompletedHours = obligatoryDone + electiveDone + flexibleDone;
  const integralizedHours = Math.min(
    info.minimumTotalHours,
    Math.min(obligatoryDone, obligatoryRequired) +
      Math.min(electiveDone, electiveRequired) +
      Math.min(flexibleDone, flexibleRequired),
  );
  const percent =
    info.minimumTotalHours > 0
      ? Math.min(100, (integralizedHours / info.minimumTotalHours) * 100)
      : 0;

  return {
    obligatoryDone,
    obligatoryRequired,
    obligatoryCountDone,
    obligatoryCountTotal,
    electiveDone,
    electiveRequired,
    flexibleDone,
    flexibleRequired,
    integralizedHours,
    totalCompletedHours,
    minimumTotalHours: info.minimumTotalHours,
    percent,
  };
}
