import { AlertTriangle, CheckCircle2, Info, Lock, RefreshCw } from "lucide-react";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { KIND_LABELS, normalizeCode, readableName, type Course } from "@/lib/curriculum";
import { getCompositionTargets, isElective, type Solution } from "@/lib/solver";

interface Props {
  solution: Solution;
  courses: Course[];
  onPlanB: (code: string) => void;
  onEdit: () => void;
  onOpenCourse: (course: Course) => void;
}

const STATUS_META: Record<
  Solution["status"],
  { label: string; className: string; icon: typeof CheckCircle2 }
> = {
  otimo: {
    label: "Sua grade ideal está pronta!",
    className: "border-success/40 bg-success-soft text-success",
    icon: CheckCircle2,
  },
  aproximacao: {
    label: "Busca interrompida pelo limite de segurança",
    className: "border-recommend/40 bg-recommend-soft text-recommend",
    icon: Info,
  },
  inviavel: {
    label: "Configuração inviável",
    className: "border-destructive/40 bg-destructive/5 text-destructive",
    icon: AlertTriangle,
  },
  sem_candidatas: {
    label: "Sem disciplinas candidatas",
    className: "border-destructive/40 bg-destructive/5 text-destructive",
    icon: AlertTriangle,
  },
};

export function ResultPanel({ solution, courses, onPlanB, onEdit, onOpenCourse }: Props) {
  const meta = STATUS_META[solution.status];
  const StatusIcon = meta.icon;
  const nameOf = (code: string) => {
    const found = courses.find((course) => normalizeCode(course.code) === normalizeCode(code));
    return found ? found.code + " — " + readableName(found.name) : code;
  };
  const blockedEntries = Object.entries(solution.blocked);
  const { obligatoryTarget, electiveTarget } = getCompositionTargets(solution.options);
  const selectedElectives = solution.selected.filter(isElective).length;
  const selectedObligatory = solution.selected.length - selectedElectives;

  return (
    <div className="space-y-5">
      <div className={"flex items-start gap-3 rounded-xl border p-4 " + meta.className}>
        <StatusIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold">{meta.label}</p>
          <p className="mt-1 text-sm opacity-90">{solution.message}</p>
        </div>
      </div>

      {solution.selected.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Metric label="Disciplinas" value={String(solution.selected.length)} />
            <Metric label="Obrigatórias" value={String(selectedObligatory)} />
            <Metric label="Optativas" value={String(selectedElectives)} />
            <Metric label="Carga horária total" value={solution.totalHours + "h"} />
          </div>

          <div className="grid gap-3">
            {solution.selected.map((course) => (
              <article
                key={course.code}
                className="rounded-xl border border-recommend/40 bg-recommend-soft/60 p-4"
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
                      onClick={() => onPlanB(normalizeCode(course.code))}
                    >
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                      Plano B
                    </Button>
                  </div>
                </div>
                <p className="mt-3 text-sm text-foreground/80">
                  <span className="font-medium">Por quê: </span>
                  {solution.reasons[course.code]}
                </p>
              </article>
            ))}
          </div>
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={onEdit}>
          Editar escolhas
        </Button>
      </div>

      <Accordion type="single" collapsible className="surface-card px-4">
        <AccordionItem value="como" className="border-none">
          <AccordionTrigger className="text-sm font-semibold">
            Como chegamos nesta recomendação?
          </AccordionTrigger>
          <AccordionContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              <span className="font-medium text-foreground">Objetivo: </span>
              maximizar a soma das prioridades entre as grades que respeitam exatamente a composição
              solicitada.
            </p>
            <p className="font-medium text-foreground">Fórmula de prioridade por disciplina</p>
            <ul className="grid gap-1 sm:grid-cols-2">
              <li>+1000 obrigatória</li>
              <li>+500 pendente de período anterior</li>
              <li>+100 × disciplinas futuras destravadas</li>
              <li>+300 pré-requisito direto de disciplina avançada</li>
              <li>+200 gargalo na cadeia curricular</li>
              <li>+100 está no período atual</li>
              <li>+75 × períodos de atraso</li>
              <li>+50 optativa obrigatória</li>
              <li>+10 complementar</li>
            </ul>
            <p className="font-medium text-foreground">Restrições aplicadas</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Exatamente {solution.options.desiredCourses} disciplinas (limite do sistema: 4 a 7)
              </li>
              <li>Exatamente {obligatoryTarget} obrigatórias</li>
              <li>Exatamente {electiveTarget} optativas ou complementares</li>
              <li>Todos os pré-requisitos atendidos (equivalências contam como concluídas)</li>
              <li>
                {solution.options.excludedCodes.length
                  ? "Excluídas por você: " + solution.options.excludedCodes.join(", ")
                  : "Nenhuma disciplina excluída"}
              </li>
              <li>Conflitos de horário não são avaliados porque a matriz não informa horários.</li>
            </ul>
            <p>Período atual considerado: {solution.currentPeriod}º.</p>
            <p>
              Otimização realizada com CSP + Branch and Bound, utilizando Simplex internamente para
              calcular limites superiores. A carga horária é somada somente após a escolha e não
              influencia a solução.
            </p>
            <p className="tabular-nums">
              Execução: {solution.stats.visitedNodes} nós visitados · {solution.stats.prunedByBound}{" "}
              podas por limite · {solution.stats.prunedByAvailability} podas por disponibilidade ·{" "}
              {solution.stats.prunedByComposition} podas por composição ·{" "}
              {solution.stats.lpRelaxationsSolved} relaxações resolvidas ·{" "}
              {solution.stats.simplexIterations} iterações do Simplex.
            </p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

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
