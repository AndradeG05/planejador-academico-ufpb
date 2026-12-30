import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronDown,
  ClipboardList,
  GraduationCap,
} from "lucide-react";

import { CourseDialog } from "@/components/CourseDialog";
import { Flowchart, type FlowchartFilter } from "@/components/Flowchart";
import { PlannerMenu, type PlannerView } from "@/components/PlannerMenu";
import { ResultPanel } from "@/components/ResultPanel";
import { StepCompleted } from "@/components/StepCompleted";
import { StepConfig } from "@/components/StepConfig";
import { SocialLinks, type SocialLink } from "@/components/SocialLinks";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { CDIA_CURRICULUM_INFO, CURRICULUM } from "@/data/curriculum";
import {
  COMPUTER_SCIENCE_CURRICULUM,
  COMPUTER_SCIENCE_CURRICULUM_INFO,
} from "@/data/curriculum-ciencia-computacao";
import {
  COMPUTER_ENGINEERING_CURRICULUM,
  COMPUTER_ENGINEERING_CURRICULUM_INFO,
} from "@/data/curriculum-engenharia-computacao";
import { usePlanningScroll } from "@/hooks/use-planning-scroll";
import { usePanelMotion } from "@/hooks/use-scroll-motion";
import {
  computeDegreeProgress,
  distinctCourses,
  normalizeCode,
  type Course,
} from "@/lib/curriculum";
import { RESULT_DESCRIPTION } from "@/lib/result-content";
import { inferCurrentPeriod } from "@/lib/prerequisites";
import {
  checkPlan,
  getMaxCourses,
  isElective,
  MIN_COURSES,
  solveCsp,
  type Solution,
  type SolverOptions,
} from "@/lib/solver";
import { cn } from "@/lib/utils";

const SELECTED_COURSE_STORAGE_KEY = "gradeia:curso";
const LEGACY_COMPLETED_STORAGE_KEY = "gradeia:concluidas";
const COMPLETED_STORAGE_PREFIX = "gradeia:concluidas:";

const COURSE_OPTIONS = [
  {
    id: "ciencia-dados-ia",
    name: "Ciência de Dados e Inteligência Artificial",
    info: CDIA_CURRICULUM_INFO,
    courses: CURRICULUM,
  },
  {
    id: "ciencia-computacao",
    name: "Ciência da Computação",
    info: COMPUTER_SCIENCE_CURRICULUM_INFO,
    courses: COMPUTER_SCIENCE_CURRICULUM,
  },
  {
    id: "engenharia-computacao",
    name: "Engenharia da Computação",
    info: COMPUTER_ENGINEERING_CURRICULUM_INFO,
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
  "Consulte o fluxograma, marque as disciplinas concluídas e planeje o próximo semestre.";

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

// Contatos informados pela autora.
const SOCIAL_LINKS: readonly SocialLink[] = [
  { network: "linkedin", href: "https://www.linkedin.com/in/giullie-andrade-3526382a3" },
  { network: "github", href: "https://github.com/AndradeG05" },
  {
    network: "email",
    href: "https://mail.google.com/mail/?view=cm&fs=1&to=giullieandrade%40gmail.com",
  },
];

function Index() {
  const [activeView, setActiveView] = useState<PlannerView>("ferramenta");
  return (
    <div className="academic-planner">
      <div className="mx-auto w-full max-w-6xl px-4 pb-6 sm:px-6 sm:pb-10">
        <PlannerMenu activeView={activeView} onChange={setActiveView} />
        <PlannerPanels activeView={activeView} onOpenTool={() => setActiveView("ferramenta")} />
      </div>
    </div>
  );
}

function PlannerPanels({
  activeView,
  onOpenTool,
}: {
  activeView: PlannerView;
  onOpenTool: () => void;
}) {
  const [courseId, setCourseId] = useState<CourseId>(DEFAULT_COURSE_ID);
  const activeCourse = courseOption(courseId);
  const courses: Course[] = activeCourse.courses;
  const [completedCodes, setCompletedCodes] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [step, setStep] = useState(0);
  const mainRef = useRef<HTMLElement>(null);
  const navigateTo = usePlanningScroll(mainRef);
  usePanelMotion(mainRef, activeView, step);
  const [solution, setSolution] = useState<Solution | null>(null);
  const [selected, setSelected] = useState<Course | null>(null);
  const [flowchartFilter, setFlowchartFilter] = useState<FlowchartFilter>("todas");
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

  const {
    available,
    completed: effectiveCompleted,
    effective: projected,
    warning,
    historyError,
  } = useMemo(
    () => checkPlan(courses, completedCodes, options, courseId),
    [courses, completedCodes, options, courseId],
  );
  const inferredPeriod = useMemo(
    () => inferCurrentPeriod(courses, projected),
    [courses, projected],
  );
  useEffect(() => {
    setOptions((current) => ({ ...current, currentPeriod: inferredPeriod }));
  }, [inferredPeriod]);

  const recommended = useMemo(
    () => new Set((solution?.selected ?? []).map((course) => normalizeCode(course.code))),
    [solution],
  );
  const showRecommendedElectives =
    flowchartFilter === "recomendada" && Boolean(solution?.selected.some(isElective));
  const showElectives = showElectivesInFlowchart || showRecommendedElectives;

  const progress = useMemo(
    () => computeDegreeProgress(courses, effectiveCompleted, activeCourse.info),
    [courses, effectiveCompleted, activeCourse.info],
  );
  const uniqueCourses = useMemo(() => distinctCourses(courses), [courses]);
  const completedCount = uniqueCourses.filter((course) =>
    effectiveCompleted.has(normalizeCode(course.code)),
  ).length;
  const maxCourses = getMaxCourses(courseId);
  const stepWarning =
    historyError ??
    (available.length < MIN_COURSES
      ? `Restam ${available.length} disciplinas disponíveis. O planejador exige pelo menos ${MIN_COURSES} para montar a grade.`
      : null);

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
    setFlowchartFilter("todas");
    setShowElectivesInFlowchart(false);
    setSolution(null);
    setSelected(null);
    setOptions((current) => {
      const desiredCourses = Math.min(current.desiredCourses, getMaxCourses(nextCourseId));
      return {
        ...current,
        desiredCourses,
        electiveCount: Math.min(current.electiveCount, desiredCourses),
        excludedCodes: [],
      };
    });
    setStep(0);
  };

  const updateCompleted = (codes: string[]) => {
    setCompletedCodes(codes);
    setSolution(null);
    setStep(0);
  };

  const goToStep = (index: number) => {
    setStep(index);
    navigateTo("planejamento");
  };

  const run = (extraExcluded: string[] = []) => {
    const nextOptions: SolverOptions = {
      ...options,
      excludedCodes: Array.from(new Set([...options.excludedCodes, ...extraExcluded])),
    };
    if (stepWarning || warning) return;
    const result = solveCsp(courses, completedCodes, nextOptions, courseId);
    if (!result.selected.length) return;
    if (extraExcluded.length) setOptions(nextOptions);
    setSolution(result);
    goToStep(2);
  };

  return (
    <main ref={mainRef}>
      <section
        id="painel-como-utilizar"
        role="tabpanel"
        aria-labelledby="menu-como-utilizar"
        hidden={activeView !== "como-utilizar"}
        tabIndex={0}
        className="planner-panel planner-info planner-theme"
      >
        <h1>Como usar</h1>
        <p>Planeje o próximo semestre a partir das disciplinas que você já concluiu.</p>
        <ol className="planner-guide">
          <li>
            <h2>Escolha seu curso</h2>
            <p>Na ferramenta, escolha seu curso no seletor acima do fluxograma.</p>
          </li>
          <li>
            <h2>Marque as disciplinas concluídas</h2>
            <p>
              Clique em “Começar planejamento” e busque cada disciplina pelo nome ou código. Marque
              primeiro os pré-requisitos para liberar as disciplinas que dependem deles.
            </p>
          </li>
          <li>
            <h2>Configure a próxima grade</h2>
            <p>
              Clique em “Continuar”, escolha a quantidade de disciplinas e defina se deseja incluir
              optativas.
            </p>
          </li>
          <li>
            <h2>Confira a recomendação</h2>
            <p>
              Clique em “Gerar recomendação” para consultar as disciplinas sugeridas e suas
              justificativas. Confirme a oferta e os horários no SIGAA antes da matrícula.
            </p>
          </li>
        </ol>
        <p className="planner-info-note">
          As disciplinas concluídas ficam salvas neste navegador, por curso.
        </p>
        <Button
          onClick={() => {
            onOpenTool();
            navigateTo("painel-ferramenta");
          }}
        >
          Abrir ferramenta <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </section>

      <section
        id="painel-contatos"
        role="tabpanel"
        aria-labelledby="menu-contatos"
        hidden={activeView !== "contatos"}
        tabIndex={0}
        className="planner-panel planner-info planner-theme"
      >
        <div className="planner-contact-layout">
          <div>
            <h1>Contatos</h1>
            <p>
              Desenvolvido por Giullie Andrade, graduanda de Ciência de Dados e Inteligência
              Artificial na UFPB.
            </p>
            <p className="planner-info-note mt-4">
              Fique à vontade para entrar em contato ou colaborar com o site! Clique nos ícones
              disponíveis para ser direcionado ao meu perfil.
            </p>
          </div>
          <SocialLinks links={SOCIAL_LINKS} />
        </div>
      </section>

      <section
        id="painel-ferramenta"
        role="tabpanel"
        aria-labelledby="menu-ferramenta"
        hidden={activeView !== "ferramenta"}
        tabIndex={0}
        className="planner-panel"
      >
        <header className="planner-header planner-theme">
          <div className="planner-heading">
            <div className="planner-title-row">
              <GraduationCap className="planner-cap" aria-hidden="true" />
              <h1 className="planner-title">Planejador de grade curricular</h1>
            </div>
            <p className="planner-description">
              Visualize sua trajetória e planeje os próximos passos.
            </p>
            <Button className="planner-start mt-6" onClick={() => goToStep(0)}>
              <ClipboardList className="size-4" aria-hidden="true" />
              Começar planejamento
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <div className="planner-progress">
            <p className="planner-progress-title">Seu progresso</p>
            <p className="planner-progress-count">
              <strong>{completedCount}</strong> de {uniqueCourses.length} disciplinas concluídas
            </p>
            <Progress value={progress.percent} className="planner-progress-bar" />
            <div className="planner-progress-hours">
              <span>Carga horária integralizada</span>
              <span className="tabular-nums">
                {progress.integralizedHours}h / {progress.minimumTotalHours}h
              </span>
            </div>
          </div>
        </header>

        <div className="planner-toolbar planner-theme">
          <div className="planner-ocean" aria-hidden="true" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="planner-course"
                aria-label="Trocar curso"
                aria-describedby="current-course"
              >
                <span className="planner-course-label">Curso</span>
                <span className="planner-course-name">
                  <span id="current-course">{activeCourse.name}</span>
                  <ChevronDown size={20} aria-hidden="true" />
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              sideOffset={8}
              className="w-[calc(100vw-2rem)] max-w-sm"
              aria-label="Escolher curso"
            >
              {COURSE_OPTIONS.map((course) => (
                <DropdownMenuItem
                  key={course.id}
                  aria-current={course.id === courseId ? "true" : undefined}
                  className={cn(
                    "min-h-11 cursor-pointer justify-between gap-2 whitespace-normal",
                    course.id === courseId && "bg-secondary",
                  )}
                  onSelect={() => changeCourse(course.id)}
                >
                  {course.name}
                  {course.id === courseId && (
                    <Check aria-hidden="true" className="size-4 shrink-0" />
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <label htmlFor="show-electives-flowchart" className="planner-electives">
            <span>
              {showRecommendedElectives ? "Optativas da recomendação" : "Mostrar optativas"}
            </span>
            <Switch
              id="show-electives-flowchart"
              checked={showElectives}
              disabled={showRecommendedElectives}
              onCheckedChange={setShowElectivesInFlowchart}
            />
          </label>
        </div>

        <Flowchart
          key={courseId}
          courses={courses}
          filter={flowchartFilter}
          onFilterChange={setFlowchartFilter}
          showElectives={showElectives}
          layoutKey={courseId + ":" + showElectives}
          completed={effectiveCompleted}
          projected={projected}
          recommended={recommended}
          onSelect={setSelected}
          selectedCode={selected ? normalizeCode(selected.code) : null}
        />

        <div className="planner-source-note mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <ArrowDown className="size-3.5" aria-hidden="true" />
          Matriz {activeCourse.info.curriculumCode} ({courses.length} componentes). Confirme sempre
          a oferta no SIGAA.
        </div>

        <section
          id="planejamento"
          tabIndex={-1}
          aria-label="Planejamento"
          className="planning-section planner-theme mt-10 scroll-mt-6"
        >
          <ol className="planning-steps" aria-label="Etapas do planejamento">
            {STEPS.map((label, index) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => goToStep(index)}
                  aria-current={step === index ? "step" : undefined}
                  disabled={(index > 0 && !!stepWarning) || (index === 2 && !solution)}
                  className={cn("planning-step", step === index && "planning-step-current")}
                >
                  <span className="planning-step-number" aria-hidden="true">
                    {index < step ? <Check className="size-4" /> : index + 1}
                  </span>
                  <span>{label}</span>
                </button>
              </li>
            ))}
          </ol>

          <div className="planning-content">
            <p className="mb-2 text-sm font-medium text-muted-foreground">{activeCourse.name}</p>
            <h2 className={cn("text-xl font-bold tracking-tight", step === 2 ? "mb-2" : "mb-6")}>
              {STEPS[step]}
            </h2>
            {step === 2 && (
              <p className="mb-6 max-w-prose text-sm text-muted-foreground">{RESULT_DESCRIPTION}</p>
            )}

            {step === 0 && (
              <StepCompleted
                key={courseId}
                active={activeView === "ferramenta"}
                courses={courses}
                completedCodes={completedCodes}
                completedCount={completedCount}
                totalCount={uniqueCourses.length}
                effectiveCompleted={effectiveCompleted}
                progress={progress}
                warning={stepWarning}
                onChange={updateCompleted}
                onClear={() => updateCompleted([])}
                onContinue={() => goToStep(1)}
              />
            )}
            {step === 1 && (
              <StepConfig
                options={options}
                maxCourses={maxCourses}
                onChange={(patch) => {
                  setSolution(null);
                  setOptions((current) => ({ ...current, ...patch }));
                }}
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
                courseName={activeCourse.name}
                onPlanB={(code) => run([code])}
                onEdit={() => goToStep(1)}
                onShowFlowchart={() => {
                  setFlowchartFilter("recomendada");
                  navigateTo("fluxograma");
                }}
                onOpenCourse={setSelected}
              />
            )}

            {step === 1 && (
              <div className="planning-navigation">
                <Button variant="outline" onClick={() => goToStep(0)}>
                  Voltar
                </Button>
                <Button className="gap-2" disabled={Boolean(warning)} onClick={() => run()}>
                  <ClipboardList className="size-4" aria-hidden="true" />
                  Gerar recomendação
                </Button>
              </div>
            )}
          </div>
        </section>
      </section>

      <footer className="planner-footer planner-theme mt-10 border-t border-border pt-5 text-xs text-muted-foreground">
        <div>
          <p>Dados curriculares consultados no SIGAA/UFPB</p>
          <p className="mt-1">Desenvolvido por Giullie Andrade</p>
        </div>
      </footer>

      <CourseDialog
        course={selected}
        courses={courses}
        completed={effectiveCompleted}
        projected={projected}
        recommended={recommended}
        reason={selected ? solution?.reasons[selected.code] : undefined}
        onOpenChange={(open) => !open && setSelected(null)}
      />
    </main>
  );
}
