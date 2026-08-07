import { useMemo, useState } from "react";
import { CheckCircle2, Search, Trash2 } from "lucide-react";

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
import { KIND_LABELS, normalizeCode, readableName, type Course } from "@/lib/curriculum";
import { cn } from "@/lib/utils";

interface Props {
  courses: Course[];
  completedCodes: string[];
  onToggle: (code: string) => void;
  onTogglePeriod: (period: number, select: boolean) => void;
  onClear: () => void;
}

export function StepCompleted({
  courses,
  completedCodes,
  onToggle,
  onTogglePeriod,
  onClear,
}: Props) {
  const [query, setQuery] = useState("");
  const completed = useMemo(() => new Set(completedCodes.map(normalizeCode)), [completedCodes]);

  const totalHours = courses.reduce((sum, c) => sum + c.hours, 0);
  const doneHours = courses
    .filter((c) => completed.has(normalizeCode(c.code)))
    .reduce((sum, c) => sum + c.hours, 0);

  const groups = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
    const filtered = courses.filter(
      (course) =>
        !normalizedQuery ||
        course.code.toLocaleLowerCase("pt-BR").includes(normalizedQuery) ||
        course.name.toLocaleLowerCase("pt-BR").includes(normalizedQuery),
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por código ou nome"
            aria-label="Buscar disciplina"
            className="pl-9"
          />
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="gap-2">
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
              <AlertDialogAction onClick={onClear}>Limpar</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <div className="rounded-lg border border-border bg-secondary/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium">
            {completed.size} de {courses.length} disciplinas concluídas
          </span>
          <span className="text-muted-foreground">
            {doneHours}h de {totalHours}h
          </span>
        </div>
        <Progress value={(doneHours / totalHours) * 100} className="mt-2 h-2" />
      </div>

      <div className="space-y-5">
        {groups.map((group) => {
          const allSelected = group.items.every((c) => completed.has(normalizeCode(c.code)));
          return (
            <div key={group.period}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">
                  {group.period === 0 ? "Optativas e complementares" : `${group.period}º período`}
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onTogglePeriod(group.period, !allSelected)}
                >
                  {allSelected ? "Desmarcar período" : "Marcar período inteiro"}
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((course) => {
                  const isDone = completed.has(normalizeCode(course.code));
                  return (
                    <button
                      key={course.code}
                      type="button"
                      aria-pressed={isDone}
                      onClick={() => onToggle(course.code)}
                      className={cn(
                        "flex items-start gap-2 rounded-lg border p-3 text-left text-sm transition-colors",
                        isDone
                          ? "border-success/50 bg-success-soft"
                          : "border-border bg-card hover:bg-secondary",
                      )}
                    >
                      <CheckCircle2
                        className={cn(
                          "mt-0.5 size-4 shrink-0",
                          isDone ? "text-success" : "text-muted-foreground/50",
                        )}
                        aria-hidden="true"
                      />
                      <span>
                        <span className="block text-[10px] font-medium text-muted-foreground">
                          {course.code}
                        </span>
                        <span className="block font-semibold leading-snug">
                          {readableName(course.name)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {course.hours}h · {KIND_LABELS[course.kind] ?? course.kind}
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
    </div>
  );
}
