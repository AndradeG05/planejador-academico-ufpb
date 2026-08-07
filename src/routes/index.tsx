import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowDown, ClipboardList, GraduationCap } from "lucide-react";

import { CourseDialog } from "@/components/CourseDialog";
import { Flowchart } from "@/components/Flowchart";
import { ResultPanel } from "@/components/ResultPanel";
import { StepCompleted } from "@/components/StepCompleted";
import { StepConfig } from "@/components/StepConfig";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { CURRICULUM } from "@/data/curriculum";
import { COMPUTER_SCIENCE_CURRICULUM } from "@/data/curriculum-ciencia-computacao";
import { COMPUTER_ENGINEERING_CURRICULUM } from "@/data/curriculum-engenharia-computacao";
import { normalizeCode, type Course } from "@/lib/curriculum";
import {
  availableCourses as listAvailable,
  expandCompletedByEquivalence,
  inferCurrentPeriod,
} from "@/lib/prerequisites";
import { solveCsp, validateOptions, type Solution, type SolverOptions } from "@/lib/solver";
import { cn } from "@/lib/utils";

const SELECTED_COURSE_STORAGE_KEY = "gradeia:curso";
const LEGACY_COMPLETED_STORAGE_KEY = "gradeia:concluidas";
const COMPLETED_STORAGE_PREFIX = "gradeia:concluidas:";

const COURSE_OPTIONS = [
  {
    id: "ciencia-dados-ia",
    name: "Ciência de Dados e Inteligência Artificial",
    courses: CURRICULUM,
  },
  {
    id: "ciencia-computacao",
    name: "Ciência da Computação",
    courses: COMPUTER_SCIENCE_CURRICULUM,
  },
  {
    id: "engenharia-computacao",
    name: "Engenharia da Computação",
    courses: COMPUTER_ENGINEERING_CURRICULUM,
  },
] as const;

type CourseId = (typeof COURSE_OPTIONS)[number]["id"];

const DEFAULT_COURSE_ID: CourseId = "ciencia-dados-ia";

function isCourseId(value: string | null): value is CourseId {
  return COURSE_OPTIONS.some((course) => course.id === value);
}

function courseOption(courseId: CourseId) {
  return COURSE_OPTIONS.find((course) => course.id === courseId)!;
}

function completedStorageKey(courseId: CourseId) {
  return COMPLETED_STORAGE_PREFIX + courseId;
}

function readCompletedCodes(courseId: CourseId, courses: readonly Course[]): string[] {
  const scoped = window.localStorage.getItem(completedStorageKey(courseId));
  const stored =
    scoped ??
    (courseId === DEFAULT_COURSE_ID
      ? window.localStorage.getItem(LEGACY_COMPLETED_STORAGE_KEY)
      : null);
  if (!stored) return [];

  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed)) return [];

  const courseCodes = new Set(courses.map((course) => normalizeCode(course.code)));
  return Array.from(
    new Set(
      parsed
        .filter((code): code is string => typeof code === "string")
        .map(normalizeCode)
        .filter((code) => courseCodes.has(code)),
    ),
  );
}

const TITLE = "Planejador de grade curricular";
const DESCRIPTION =
  "Marque as disciplinas concluídas e receba uma grade recomendada e explicável para o próximo semestre, com fluxograma curricular interativo.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const STEPS = ["O que você já concluiu?", "Configure sua próxima grade", "Resultado"];

function Index() {
  const [courseId, setCourseId] = useState<CourseId>(DEFAULT_COURSE_ID);
  const activeCourse = courseOption(courseId);
  const courses: Course[] = activeCourse.courses;
  const [completedCodes, setCompletedCodes] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [step, setStep] = useState(0);
  const [solution, setSolution] = useState<Solution | null>(null);
  const [selected, setSelected] = useState<Course | null>(null);
  const [showElectivesInFlowchart, setShowElectivesInFlowchart] = useState(false);
  const [options, setOptions] = useState<SolverOptions>({
    desiredCourses: 4,
    includeElectives: false,
    electiveCount: 0,
    currentPeriod: 1,
    excludedCodes: [],
  });

  useEffect(() => {
    try {
      const storedCourseId = window.localStorage.getItem(SELECTED_COURSE_STORAGE_KEY);
      const nextCourseId = isCourseId(storedCourseId) ? storedCourseId : DEFAULT_COURSE_ID;
      const nextCourse = courseOption(nextCourseId);
      setCourseId(nextCourseId);
      setCompletedCodes(readCompletedCodes(nextCourseId, nextCourse.courses));
    } catch {
      /* localStorage indisponível */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(SELECTED_COURSE_STORAGE_KEY, courseId);
      window.localStorage.setItem(completedStorageKey(courseId), JSON.stringify(completedCodes));
    } catch {
      /* localStorage indisponível */
    }
  }, [completedCodes, courseId, hydrated]);

  const effectiveCompleted = useMemo(
    () => expandCompletedByEquivalence(courses, completedCodes),
    [courses, completedCodes],
  );
  const inferredPeriod = useMemo(
    () => inferCurrentPeriod(courses, effectiveCompleted),
    [courses, effectiveCompleted],
  );
  const available = useMemo(
    () => listAvailable(courses, effectiveCompleted),
    [courses, effectiveCompleted],
  );

  useEffect(() => {
    setOptions((current) => ({ ...current, currentPeriod: inferredPeriod }));
  }, [inferredPeriod]);

  const recommended = useMemo(
    () => new Set((solution?.selected ?? []).map((course) => normalizeCode(course.code))),
    [solution],
  );

  const totalHours = courses.reduce((total, course) => total + course.hours, 0);
  const doneHours = courses
    .filter((course) => effectiveCompleted.has(normalizeCode(course.code)))
    .reduce((total, course) => total + course.hours, 0);
  const warning = validateOptions(options);

  const changeCourse = (nextCourseId: CourseId) => {
    if (nextCourseId === courseId) return;

    const nextCourse = courseOption(nextCourseId);
    let nextCompletedCodes: string[] = [];
    try {
      window.localStorage.setItem(completedStorageKey(courseId), JSON.stringify(completedCodes));
      nextCompletedCodes = readCompletedCodes(nextCourseId, nextCourse.courses);
      window.localStorage.setItem(SELECTED_COURSE_STORAGE_KEY, nextCourseId);
    } catch {
      /* localStorage indisponível */
    }

    setCourseId(nextCourseId);
    setCompletedCodes(nextCompletedCodes);
    setShowElectivesInFlowchart(false);
    setSolution(null);
    setSelected(null);
    setOptions((current) => ({ ...current, excludedCodes: [] }));
    setStep((current) => (current === 2 ? 0 : current));
  };

  const toggle = (code: string) => {
    const normalized = normalizeCode(code);
    setCompletedCodes((current) =>
      current.includes(normalized)
        ? current.filter((candidateCode) => candidateCode !== normalized)
        : [...current, normalized],
    );
  };

  const togglePeriod = (period: number, select: boolean) => {
    const codes = courses
      .filter((course) => course.period === period)
      .map((course) => normalizeCode(course.code));
    setCompletedCodes((current) =>
      select
        ? Array.from(new Set([...current, ...codes]))
        : current.filter((code) => !codes.includes(code)),
    );
  };

  const run = (extraExcluded: string[] = []) => {
    const nextOptions: SolverOptions = {
      ...options,
      excludedCodes: Array.from(new Set([...options.excludedCodes, ...extraExcluded])),
    };
    if (extraExcluded.length) setOptions(nextOptions);
    if (validateOptions(nextOptions)) {
      setStep(1);
      return;
    }
    setSolution(solveCsp(courses, completedCodes, nextOptions));
    setStep(2);
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <header className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-primary">
              <GraduationCap className="size-4" aria-hidden="true" />
              {activeCourse.name}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Planejador de grade curricular
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
              Visualize sua trajetória e planeje os próximos passos.
            </p>
          </div>
          <Button
            className="gap-2"
            onClick={() => {
              setStep(0);
              document.getElementById("planejamento")?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            <ClipboardList className="size-4" aria-hidden="true" />
            Começar planejamento
          </Button>
        </div>
        <div className="mt-4 max-w-md">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {effectiveCompleted.size} de {courses.length} disciplinas concluídas
            </span>
            <span className="tabular-nums">
              {doneHours}h / {totalHours}h
            </span>
          </div>
          <Progress value={(doneHours / totalHours) * 100} className="mt-1.5 h-2" />
        </div>
      </header>

      <div className="mb-3 flex flex-col gap-2 rounded-lg border border-border bg-card px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-sm">
          <span className="text-muted-foreground">Curso: </span>
          <span className="font-semibold">{activeCourse.name}</span>
        </p>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="bg-primary font-semibold text-primary-foreground shadow-sm hover:bg-sidebar-primary hover:text-primary-foreground active:bg-sidebar-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
              >
                Trocar curso
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-[calc(100vw-2rem)] max-w-sm"
              aria-label="Escolher curso"
            >
              {COURSE_OPTIONS.map((course) => (
                <DropdownMenuItem
                  key={course.id}
                  aria-current={course.id === courseId ? "true" : undefined}
                  className={cn("whitespace-normal", course.id === courseId && "bg-secondary")}
                  onSelect={() => changeCourse(course.id)}
                >
                  {course.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <label
            htmlFor="show-electives-flowchart"
            className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm font-semibold"
          >
            <Switch
              id="show-electives-flowchart"
              checked={showElectivesInFlowchart}
              onCheckedChange={setShowElectivesInFlowchart}
              aria-label="Mostrar optativas"
            />
            <span>Mostrar optativas</span>
          </label>
        </div>
      </div>

      <Flowchart
        key={courseId}
        courses={courses}
        showElectives={showElectivesInFlowchart}
        layoutKey={courseId + ":" + showElectivesInFlowchart}
        completed={effectiveCompleted}
        recommended={recommended}
        onSelect={setSelected}
        selectedCode={selected ? normalizeCode(selected.code) : null}
      />

      <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
        <ArrowDown className="size-3.5" aria-hidden="true" />
        Matriz fornecida no projeto ({courses.length} componentes). Confirme sempre a oferta no
        SIGAA.
      </div>

      <section id="planejamento" className="mt-10 scroll-mt-6">
        <ol className="mb-6 flex flex-wrap gap-2" aria-label="Etapas do planejamento">
          {STEPS.map((label, index) => (
            <li key={label}>
              <button
                type="button"
                onClick={() => setStep(index)}
                aria-current={step === index ? "step" : undefined}
                disabled={index === 2 && !solution}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50",
                  step === index
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-secondary",
                )}
              >
                {index + 1}. {label}
              </button>
            </li>
          ))}
        </ol>

        <div className="surface-card p-4 sm:p-6">
          <h2 className="mb-1 text-lg font-bold">{STEPS[step]}</h2>
          <p className="mb-5 text-sm text-muted-foreground">
            {step === 0 &&
              "Marque tudo que você já pagou. Suas marcações ficam salvas neste navegador."}
            {step === 1 && "Defina a quantidade e a composição exatas da próxima grade."}
            {step === 2 && "Recomendação para o próximo semestre."}
          </p>

          {step === 0 && (
            <StepCompleted
              key={courseId}
              courses={courses}
              completedCodes={completedCodes}
              onToggle={toggle}
              onTogglePeriod={togglePeriod}
              onClear={() => setCompletedCodes([])}
            />
          )}
          {step === 1 && (
            <StepConfig
              options={options}
              onChange={(patch) => setOptions((current) => ({ ...current, ...patch }))}
              inferredPeriod={inferredPeriod}
              maxPeriod={Math.max(1, ...courses.map((course) => course.period))}
              availableCourses={available}
              warning={warning}
            />
          )}
          {step === 2 && solution && (
            <ResultPanel
              solution={solution}
              courses={courses}
              onPlanB={(code) => run([code])}
              onEdit={() => setStep(1)}
              onOpenCourse={setSelected}
            />
          )}

          {step < 2 && (
            <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-border pt-5">
              {step > 0 && (
                <Button variant="outline" onClick={() => setStep(step - 1)}>
                  Voltar
                </Button>
              )}
              {step === 0 && <Button onClick={() => setStep(1)}>Continuar</Button>}
              {step === 1 && (
                <Button className="gap-2" disabled={Boolean(warning)} onClick={() => run()}>
                  <ClipboardList className="size-4" aria-hidden="true" />
                  Gerar recomendação
                </Button>
              )}
              {step === 1 && warning && <span className="text-sm text-destructive">{warning}</span>}
            </div>
          )}
        </div>
      </section>

      <footer className="mt-10 border-t border-border pt-5 text-xs text-muted-foreground">
        <p>Dados curriculares consultados no SIGAA/UFPB</p>
        <p className="mt-1">Desenvolvido por Giullie Andrade</p>
      </footer>

      <CourseDialog
        course={selected}
        courses={courses}
        completed={effectiveCompleted}
        recommended={recommended}
        reason={selected ? solution?.reasons[selected.code] : undefined}
        onOpenChange={(open) => !open && setSelected(null)}
      />
    </main>
  );
}
