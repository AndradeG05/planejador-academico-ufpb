import { useId, useMemo, useRef, useState } from "react";
import { ArrowRight, Lock, Search, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  KIND_LABELS,
  normalizeCode,
  readableName,
  type Course,
  type DegreeProgress,
} from "@/lib/curriculum";
import { useCourseGroupScrollMotion } from "@/hooks/use-scroll-motion";
import { changeCompleted, missingPrerequisites } from "@/lib/prerequisites";
import { cn } from "@/lib/utils";

interface Props {
  active: boolean;
  courses: Course[];
  completedCodes: string[];
  completedCount: number;
  totalCount: number;
  effectiveCompleted: Set<string>;
  progress: DegreeProgress;
  warning: string | null;
  onChange: (next: string[]) => void;
  onClear: () => void;
  onContinue: () => void;
}

export function StepCompleted({
  active,
  courses,
  completedCodes,
  completedCount,
  totalCount,
  effectiveCompleted,
  progress,
  warning,
  onChange,
  onClear,
  onContinue,
}: Props) {
  const [query, setQuery] = useState("");
  const warningId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  useCourseGroupScrollMotion(listRef, active && !query.trim());
  const [error, setError] = useState<{ period: number; message: string } | null>(null);
  const completed = new Set(completedCodes);
  const names = new Map(courses.map((c) => [normalizeCode(c.code), readableName(c.name)]));
  const change = (codes: string[], select: boolean, period: number) => {
    const result = changeCompleted(courses, completedCodes, codes, select);
    if (typeof result === "string") {
      setError({ period, message: result });
      return;
    }
    setError(null);
    onChange(result);
  };
  const groups = useMemo(() => {
    const normalize = (s: string) =>
      s
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLocaleLowerCase("pt-BR")
        .trim();
    const normalizedQuery = normalize(query);
    const filtered = courses.filter(
      (course) =>
        !normalizedQuery ||
        course.code.toLocaleLowerCase("pt-BR").includes(normalizedQuery) ||
        normalize(course.name).includes(normalizedQuery),
    );
    const map = new Map<number, Course[]>();
    for (const course of filtered)
      map.set(course.period, [...(map.get(course.period) ?? []), course]);
    const keys = Array.from(map.keys()).sort((a, b) => a - b);
    return [...keys.filter((k) => k > 0), ...(map.has(0) ? [0] : [])].map((period) => ({
      period,
      items: map.get(period) ?? [],
    }));
  }, [courses, query]);

  const continueButton = (
    <Button
      type="button"
      className="min-h-11"
      disabled={Boolean(warning)}
      aria-describedby={warning ? warningId : undefined}
      onClick={onContinue}
    >
      Continuar
      <ArrowRight className="size-4" aria-hidden="true" />
    </Button>
  );

  return (
    <div className="completed-step space-y-6">
      <div className="completed-tools">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(event) => {
              setError(null);
              setQuery(event.target.value);
            }}
            placeholder="Buscar por código ou nome"
            aria-label="Buscar disciplina"
            className="course-search pl-9"
          />
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="clear-progress gap-2">
              <Trash2 className="size-4" aria-hidden="true" />
              Limpar progresso
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Limpar todo o progresso?</AlertDialogTitle>
              <AlertDialogDescription>
                Todas as disciplinas marcadas como concluídas serão desmarcadas neste navegador.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setError(null);
                  onClear();
                }}
              >
                Limpar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="completed-summary min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-medium">
              {completedCount} de {totalCount} disciplinas concluídas
            </span>
            <span className="tabular-nums">
              {progress.integralizedHours}h de {progress.minimumTotalHours}h
            </span>
          </div>
          <Progress value={progress.percent} className="completed-progress mt-3 h-1.5" />
        </div>
        {continueButton}
        {warning && (
          <p id={warningId} role="alert" className="basis-full text-sm text-destructive">
            {warning}
          </p>
        )}
      </div>

      <div className="course-groups" ref={listRef}>
        {groups.map((group) => {
          const marked = group.items.filter((c) => completed.has(normalizeCode(c.code)));
          const eligible = group.items.filter(
            (c) =>
              !effectiveCompleted.has(normalizeCode(c.code)) &&
              !missingPrerequisites(c, effectiveCompleted).length,
          );
          const remove = !eligible.length && marked.length > 0;
          const periodCodes = (remove ? marked : eligible).map((c) => c.code);
          const partial = eligible.length + marked.length < group.items.length;
          return (
            <div key={group.period} className="course-group">
              <div className="course-group-heading">
                <div className="course-period-title">
                  <h4 className="text-sm font-bold">
                    {group.period === 0 ? "Optativas e complementares" : `${group.period}º período`}
                  </h4>
                  <span className="course-period-count">
                    {marked.length}/{group.items.length} concluídas
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mark-period touch-pan-y"
                  disabled={!periodCodes.length}
                  onClick={() => change(periodCodes, !remove, group.period)}
                >
                  {remove
                    ? query.trim()
                      ? "Desmarcar visíveis"
                      : "Desmarcar período"
                    : partial
                      ? "Marcar disponíveis"
                      : query.trim()
                        ? "Marcar visíveis"
                        : "Marcar período inteiro"}
                </Button>
              </div>
              {error?.period === group.period && (
                <p role="alert" className="mb-3 text-sm text-destructive">
                  {error.message}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((course) => {
                  const code = normalizeCode(course.code);
                  const isDone = completed.has(code);
                  const equivalent = !isDone && effectiveCompleted.has(code);
                  const missing = missingPrerequisites(course, effectiveCompleted);
                  const locked = !isDone && (equivalent || missing.length > 0);
                  return (
                    <button
                      key={course.code}
                      type="button"
                      aria-pressed={isDone}
                      disabled={locked}
                      data-kind={course.kind}
                      onClick={() => change([code], !isDone, group.period)}
                      className={cn(
                        "course-choice touch-pan-y",
                        isDone && "course-choice-completed",
                      )}
                    >
                      {locked ? (
                        <Lock
                          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      ) : (
                        <span className="course-checkmark" aria-hidden="true" />
                      )}
                      <span className="course-choice-content">
                        <span className="course-choice-code">{course.code}</span>
                        <span className="course-choice-name">{readableName(course.name)}</span>
                        {equivalent ? (
                          <span className="mb-3 text-xs text-muted-foreground">
                            Cumprida por equivalência
                          </span>
                        ) : (
                          missing.length > 0 && (
                            <span className="mb-3 text-xs text-muted-foreground">
                              <span className="block font-semibold">Falta concluir</span>
                              <span className="mt-1 grid gap-1">
                                {missing.map((prerequisite) => (
                                  <span key={prerequisite} className="ml-3 list-item list-disc">
                                    {names.get(normalizeCode(prerequisite)) ?? prerequisite}
                                  </span>
                                ))}
                              </span>
                            </span>
                          )
                        )}
                        <span className="course-choice-meta">
                          <span className="course-kind">
                            {KIND_LABELS[course.kind] ?? course.kind}
                          </span>
                          <span className="course-hours">{course.hours}h</span>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        {groups.length === 0 && (
          <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Nenhuma disciplina encontrada para “{query}”.
          </p>
        )}
      </div>

      <div className="planning-navigation">
        {continueButton}
        {warning && <p className="text-sm text-destructive">{warning}</p>}
      </div>
    </div>
  );
}
