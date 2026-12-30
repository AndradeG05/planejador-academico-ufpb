import { useState } from "react";
import { AlertTriangle, Download, Info, Lock, RefreshCw } from "lucide-react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { KIND_LABELS, normalizeCode, readableName, type Course } from "@/lib/curriculum";
import { RESULT_STATUS_LABELS, unlockSummary } from "@/lib/result-content";
import { compositionWarning, isElective, type Solution } from "@/lib/solver";

interface Props {
  solution: Solution;
  courses: Course[];
  courseName: string;
  onPlanB: (code: string) => void;
  onEdit: () => void;
  onShowFlowchart: () => void;
  onOpenCourse: (course: Course) => void;
}

const STATUS_META: Record<
  Exclude<Solution["status"], "otimo">,
  { label: string; className: string; icon: typeof Info }
> = {
  aproximacao: {
    label: RESULT_STATUS_LABELS.aproximacao,
    className: "border-recommend/40 bg-recommend-soft text-recommend",
    icon: Info,
  },
  inviavel: {
    label: RESULT_STATUS_LABELS.inviavel,
    className: "border-destructive/40 bg-destructive/5 text-destructive",
    icon: AlertTriangle,
  },
  sem_candidatas: {
    label: RESULT_STATUS_LABELS.sem_candidatas,
    className: "border-destructive/40 bg-destructive/5 text-destructive",
    icon: AlertTriangle,
  },
};

export function ResultPanel({
  solution,
  courses,
  courseName,
  onPlanB,
  onEdit,
  onShowFlowchart,
  onOpenCourse,
}: Props) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const meta = solution.status === "otimo" ? null : STATUS_META[solution.status];
  const StatusIcon = meta?.icon;
  const nameOf = (code: string) => {
    const found = courses.find((course) => normalizeCode(course.code) === normalizeCode(code));
    return found ? `${readableName(found.name)} (${found.code})` : code;
  };
  const blockedEntries = Object.entries(solution.blocked);
  const selectedElectives = solution.selected.filter(isElective).length;
  const selectedObligatory = solution.selected.length - selectedElectives;

  const downloadPdf = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const { downloadResultPdf } = await import("@/lib/download-result-pdf");
      await downloadResultPdf(solution, courses, courseName);
    } catch {
      setExportError("Não foi possível baixar o PDF. Tente novamente.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {meta && StatusIcon && (
        <div className={"flex items-start gap-3 rounded-xl border p-4 " + meta.className}>
          <StatusIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">{meta.label}</p>
            <p className="mt-1 text-sm opacity-90">{solution.message}</p>
          </div>
        </div>
      )}

      {solution.selected.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Metric label="Disciplinas" value={String(solution.selected.length)} />
            <Metric label="Obrigatórias" value={String(selectedObligatory)} />
            <Metric label="Optativas" value={String(selectedElectives)} />
            <Metric label="Carga horária total" value={solution.totalHours + "h"} />
          </div>

          {solution.newlyUnlocked.length ? (
            <details className="surface-card p-4 text-sm">
              <summary className="cursor-pointer font-semibold">{unlockSummary(solution)}</summary>
              <ul className="mt-3 space-y-1 text-muted-foreground">
                {solution.newlyUnlocked.map((course) => (
                  <li key={course.code}>{nameOf(course.code)}</li>
                ))}
              </ul>
            </details>
          ) : (
            <p className="text-sm text-muted-foreground">{unlockSummary(solution)}</p>
          )}

          <div className="grid gap-3">
            {solution.selected.map((course) => {
              const noReplacement = compositionWarning(
                solution.candidates.filter((item) => item.code !== course.code),
                solution.options,
              );
              return (
                <article
                  key={course.code}
                  className="rounded-xl border-2 border-border bg-white p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-medium text-muted-foreground">{course.code}</p>
                      <h4 className="text-sm font-semibold">{readableName(course.name)}</h4>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <Badge variant="secondary">{course.hours}h</Badge>
                        <Badge variant="secondary">
                          {course.period === 0 ? "Sem período fixo" : course.period + "º período"}
                        </Badge>
                        <Badge variant="secondary">{KIND_LABELS[course.kind] ?? course.kind}</Badge>
                        <Badge variant="outline">
                          {solution.priorities[course.code]?.total ?? 0} pts
                        </Badge>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="ghost" size="sm" onClick={() => onOpenCourse(course)}>
                        Detalhes
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        disabled={!!noReplacement}
                        aria-describedby={noReplacement ? `plan-b-${course.code}` : undefined}
                        onClick={() => onPlanB(normalizeCode(course.code))}
                      >
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                        Plano B
                      </Button>
                    </div>
                  </div>
                  {noReplacement && (
                    <p id={`plan-b-${course.code}`} className="mt-2 text-xs text-muted-foreground">
                      Sem substituta disponível para esta vaga. Edite a composição ou as exclusões
                      para tentar o Plano B.
                    </p>
                  )}
                  <p className="mt-3 text-sm text-foreground/80">
                    <span className="font-medium">Por quê: </span>
                    {solution.reasons[course.code]}
                  </p>
                </article>
              );
            })}
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" aria-controls="fluxograma" onClick={onShowFlowchart}>
          Ver no fluxograma
        </Button>
        <Button variant="outline" onClick={onEdit}>
          Editar escolhas
        </Button>
        <Button
          variant="outline"
          onClick={downloadPdf}
          disabled={exporting}
          aria-busy={exporting}
          className="gap-1.5 [&_svg]:size-3.5"
        >
          <Download aria-hidden="true" />
          {exporting ? "Gerando PDF…" : "Baixar PDF"}
        </Button>
      </div>
      {exportError && (
        <p role="alert" className="text-sm text-foreground">
          {exportError}
        </p>
      )}

      {blockedEntries.length > 0 && (
        <Accordion type="single" collapsible className="surface-card px-4">
          <AccordionItem value="bloq" className="border-none">
            <AccordionTrigger className="text-sm font-semibold">
              <span className="flex items-center gap-2">
                <Lock className="size-4" aria-hidden="true" />
                Disciplinas bloqueadas ({blockedEntries.length})
              </span>
            </AccordionTrigger>
            <AccordionContent>
              <ul className="space-y-2 text-sm">
                {blockedEntries.map(([code, missing]) => (
                  <li key={code} className="rounded-lg border border-border p-3">
                    <p className="font-medium">{nameOf(code)}</p>
                    <p className="mt-1 text-muted-foreground">
                      Faltam: {missing.map(nameOf).join("; ")}
                    </p>
                  </li>
                ))}
              </ul>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface-card min-w-0 p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}
