import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { KIND_LABELS, normalizeCode, readableName, type Course } from "@/lib/curriculum";
import { courseState, STATUS_LABELS } from "@/lib/status";

interface Props {
  course: Course | null;
  courses: Course[];
  completed: Set<string>;
  projected: Set<string>;
  recommended: Set<string>;
  reason?: string | undefined;
  onOpenChange: (open: boolean) => void;
}

export function CourseDialog({
  course,
  courses,
  completed,
  projected,
  recommended,
  reason,
  onOpenChange,
}: Props) {
  const state = course ? courseState(course, completed, recommended, projected) : null;
  const nameOf = (code: string) => {
    const found = courses.find((c) => normalizeCode(c.code) === normalizeCode(code));
    return found ? `${readableName(found.name)} (${found.code})` : code;
  };

  return (
    <Dialog open={Boolean(course)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        {course && state && (
          <>
            <DialogHeader>
              <DialogTitle className="text-base leading-snug">
                {readableName(course.name)}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline" className="font-medium">
                  {course.code}
                </Badge>
                <Badge variant="secondary">{KIND_LABELS[course.kind] ?? course.kind}</Badge>
                <Badge variant="secondary">{course.hours}h</Badge>
                <Badge variant="secondary">
                  {course.period === 0 ? "Sem período fixo" : `${course.period}º período`}
                </Badge>
                <Badge variant="outline">{STATUS_LABELS[state.status]}</Badge>
              </div>

              <div>
                <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Pré-requisitos
                </h4>
                {course.prerequisites.length === 0 ? (
                  <p className="text-muted-foreground">Nenhum pré-requisito na matriz.</p>
                ) : (
                  <ul className="space-y-1">
                    {course.prerequisites.map((prereq) => {
                      const done = completed.has(normalizeCode(prereq));
                      const simulated = !done && projected.has(normalizeCode(prereq));
                      return (
                        <li key={prereq} className="flex items-start gap-2">
                          <span
                            className={done ? "text-success" : "text-blocked"}
                            aria-hidden="true"
                          >
                            {done ? "✓" : "•"}
                          </span>
                          <span className={done ? "text-foreground" : "text-muted-foreground"}>
                            {nameOf(prereq)}
                            {simulated && " · Em andamento, aprovação simulada"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {state.status === "bloqueada" && (
                <div className="rounded-lg border border-border bg-blocked-soft p-3">
                  <p className="text-xs font-semibold text-blocked">Motivo do bloqueio</p>
                  <p className="mt-1 text-muted-foreground">
                    Faltam concluir: {state.missing.map(nameOf).join("; ")}.
                  </p>
                </div>
              )}

              {state.status === "recomendada" && reason && (
                <div className="rounded-lg border border-recommend/40 bg-recommend-soft p-3">
                  <p className="text-xs font-semibold text-recommend">Por que foi recomendada</p>
                  <p className="mt-1 text-foreground">{reason}</p>
                </div>
              )}

              {course.equivalences.length > 0 && (
                <p className="text-muted-foreground">
                  Equivalências: {course.equivalences.join("; ")}
                </p>
              )}

              <p className="text-xs text-muted-foreground">
                {course.schedule ? course.schedule : "Horários não informados na matriz."}
              </p>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
