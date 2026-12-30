import type { Course } from "./curriculum";
import { normalizeCode } from "./curriculum";
import { missingPrerequisites } from "./prerequisites";

export type CourseStatus =
  "concluida" | "em_andamento" | "recomendada" | "disponivel" | "bloqueada";

export interface CourseState {
  status: CourseStatus;
  missing: string[];
}

export const STATUS_LABELS: Record<CourseStatus, string> = {
  concluida: "Concluída",
  em_andamento: "Em andamento",
  recomendada: "Recomendada",
  disponivel: "Disponível",
  bloqueada: "Bloqueada",
};

export function courseState(
  course: Course,
  completed: Set<string>,
  recommended: Set<string>,
  projected = completed,
): CourseState {
  const code = normalizeCode(course.code);
  if (completed.has(code)) return { status: "concluida", missing: [] };
  if (projected.has(code)) return { status: "em_andamento", missing: [] };
  if (recommended.has(code)) return { status: "recomendada", missing: [] };
  const missing = missingPrerequisites(course, projected);
  return { status: missing.length ? "bloqueada" : "disponivel", missing };
}

/** Classes visuais por estado/tipo, usando apenas tokens do design system. */
export function courseVisual(course: Course, status: CourseStatus): string {
  if (status === "concluida") return "border-success/40 bg-success-soft text-success";
  if (status === "recomendada") return "border-recommend/50 bg-recommend-soft text-recommend";
  if (status === "bloqueada") return "border-border bg-blocked-soft text-blocked";
  if (course.kind === "optativa_obrigatoria")
    return "border-elective/40 bg-elective-soft text-elective";
  if (course.kind === "complementar")
    return "border-complementary/40 bg-complementary-soft text-complementary";
  return "border-primary/35 bg-card text-primary";
}
