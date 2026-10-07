import {
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Search, Trash2 } from "lucide-react";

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

const COURSE_TAP_TOLERANCE = 12;

interface CourseTouchSession {
  code: string;
  startX: number;
  startY: number;
  moved: boolean;
}

export function StepCompleted({
  courses,
  completedCodes,
  onToggle,
  onTogglePeriod,
  onClear,
}: Props) {
  const [query, setQuery] = useState("");
  const [optimisticCompletedCodes, setOptimisticCompletedCodes] = useState(completedCodes);
  const courseTouchSessionsRef = useRef<Map<number, CourseTouchSession>>(new Map());
  const lastTouchSelectionRef = useRef<{ code: string; timestamp: number } | null>(null);
  const completed = useMemo(
    () => new Set(optimisticCompletedCodes.map(normalizeCode)),
    [optimisticCompletedCodes],
  );

  useEffect(() => setOptimisticCompletedCodes(completedCodes), [completedCodes]);

  const toggleCourse = (code: string) => {
    const normalized = normalizeCode(code);
    setOptimisticCompletedCodes((current) =>
      current.includes(normalized)
        ? current.filter((candidateCode) => candidateCode !== normalized)
        : [...current, normalized],
    );
    startTransition(() => onToggle(code));
  };

  const handleCoursePointerDown = (event: ReactPointerEvent<HTMLButtonElement>, code: string) => {
    if (event.pointerType !== "touch") {
      lastTouchSelectionRef.current = null;
      return;
    }
    courseTouchSessionsRef.current.set(event.pointerId, {
      code,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    });
  };

  const handleCoursePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const session = courseTouchSessionsRef.current.get(event.pointerId);
    if (!session || session.moved) return;
    session.moved =
      Math.hypot(event.clientX - session.startX, event.clientY - session.startY) >=
      COURSE_TAP_TOLERANCE;
  };

  const handleCoursePointerUp = (event: ReactPointerEvent<HTMLButtonElement>, code: string) => {
    if (event.pointerType !== "touch") return;
    const session = courseTouchSessionsRef.current.get(event.pointerId);
    courseTouchSessionsRef.current.delete(event.pointerId);
    if (!session || session.code !== code) return;

    lastTouchSelectionRef.current = { code, timestamp: Date.now() };
    if (!session.moved) toggleCourse(code);
  };

  const handleCoursePointerCancel = (event: ReactPointerEvent<HTMLButtonElement>) => {
    courseTouchSessionsRef.current.delete(event.pointerId);
  };

  const handleCourseClick = (code: string) => {
    const lastTouchSelection = lastTouchSelectionRef.current;
    if (lastTouchSelection?.code === code && Date.now() - lastTouchSelection.timestamp < 1000) {
      lastTouchSelectionRef.current = null;
      return;
    }
    toggleCourse(code);
  };

  const togglePeriod = (period: number, select: boolean, periodCourses: Course[]) => {
    const periodCodes = new Set(periodCourses.map((course) => normalizeCode(course.code)));
    setOptimisticCompletedCodes((current) => {
      const next = new Set(current.map(normalizeCode));
      for (const code of periodCodes) {
        if (select) next.add(code);
        else next.delete(code);
      }
      return Array.from(next);
    });
    startTransition(() => onTogglePeriod(period, select));
  };

  const clearCompleted = () => {
    setOptimisticCompletedCodes([]);
    startTransition(onClear);
  };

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
    <div className="completed-step space-y-6">
      <div className="completed-tools">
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
              <AlertDialogAction onClick={clearCompleted}>Limpar</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <div className="completed-summary">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium">
            {completed.size} de {courses.length} disciplinas concluídas
          </span>
          <span className="tabular-nums">
            {doneHours}h de {totalHours}h
          </span>
        </div>
        <Progress
          value={(doneHours / totalHours) * 100}
          className="completed-progress mt-3 h-1.5"
        />
      </div>

      <div className="course-groups">
        {groups.map((group) => {
          const allSelected = group.items.every((c) => completed.has(normalizeCode(c.code)));
          return (
            <div key={group.period} className="course-group">
              <div className="course-group-heading">
                <div className="course-period-title">
                  <h4 className="text-sm font-bold">
                    {group.period === 0 ? "Optativas e complementares" : `${group.period}º período`}
                  </h4>
                  <span className="course-period-count">
                    {group.items.filter((c) => completed.has(normalizeCode(c.code))).length}/
                    {group.items.length} concluídas
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mark-period touch-pan-y"
                  onClick={() => togglePeriod(group.period, !allSelected, group.items)}
                >
                  {allSelected ? "Desmarcar período" : "Marcar período inteiro"}
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((course) => {
                  const isDone = completed.has(normalizeCode(course.code));
                  return (
                    <button
                      key={course.code}
                      type="button"
                      aria-pressed={isDone}
                      data-kind={course.kind}
                      onPointerDown={(event) => handleCoursePointerDown(event, course.code)}
                      onPointerMove={handleCoursePointerMove}
                      onPointerUp={(event) => handleCoursePointerUp(event, course.code)}
                      onPointerCancel={handleCoursePointerCancel}
                      onClick={() => handleCourseClick(course.code)}
                      className={cn(
                        "course-choice touch-pan-y",
                        isDone && "course-choice-completed",
                      )}
                    >
                      <span className="course-checkmark" aria-hidden="true" />
                      <span className="course-choice-content">
                        <span className="course-choice-code">{course.code}</span>
                        <span className="course-choice-name">{readableName(course.name)}</span>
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
    </div>
  );
}
