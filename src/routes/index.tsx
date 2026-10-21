import { useEffect, useMemo, useState } from "react";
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
import { Flowchart } from "@/components/Flowchart";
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
import { CURRICULUM } from "@/data/curriculum";
import { COMPUTER_SCIENCE_CURRICULUM } from "@/data/curriculum-ciencia-computacao";
import { COMPUTER_ENGINEERING_CURRICULUM } from "@/data/curriculum-engenharia-computacao";
import { normalizeCode, type Course } from "@/lib/curriculum";
import { RESULT_DESCRIPTION } from "@/lib/result-content";
import {
  availableCourses as listAvailable,
  expandCompletedByEquivalence,
  inferCurrentPeriod,
} from "@/lib/prerequisites";
import {
  getMaxCourses,
  solveCsp,
  validateOptions,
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
  const maxCourses = getMaxCourses(courseId);
  const warning = validateOptions(options, courseId);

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
    setOptions((current) => {
      const desiredCourses = Math.min(current.desiredCourses, getMaxCourses(nextCourseId));
      return {
        ...current,
        desiredCourses,
        electiveCount: Math.min(current.electiveCount, desiredCourses),
        excludedCodes: [],
      };
    });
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
    if (validateOptions(nextOptions, courseId)) {
      setStep(1);
      return;
    }
    setSolution(solveCsp(courses, completedCodes, nextOptions, courseId));
    setStep(2);
  };

  return (
    <main className="academic-planner mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <PlannerMenu activeView={activeView} onChange={setActiveView} />

      <section
        id="painel-como-utilizar"
        role="tabpanel"
        aria-labelledby="menu-como-utilizar"
        hidden={activeView !== "como-utilizar"}
        tabIndex={0}
        className="planner-panel planner-info planner-theme"
      >
        <h1>Como utilizar</h1>
        <p>Planeje o próximo semestre a partir das disciplinas que você já concluiu.</p>
        <ol className="planner-guide">
          <li>
            <h2>Escolha seu curso</h2>
            <p>Na ferramenta, use “Trocar curso” para selecionar a matriz curricular.</p>
          </li>
          <li>
            <h2>Marque as disciplinas concluídas</h2>
            <p>
              Clique em “Começar planejamento”. Busque uma disciplina pelo nome ou código e marque
              as que você já concluiu. Você também pode marcar um período inteiro.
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
        <p className="planner-info-note">Suas marcações ficam salvas neste navegador, por curso.</p>
        <Button onClick={() => setActiveView("ferramenta")}>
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
              Desenvolvido por Giullie Andrade, graduanda de Ciências de dados e Inteligência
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
            <Button
              className="planner-start"
              onClick={() => {
                setStep(0);
                document.getElementById("planejamento")?.scrollIntoView({ behavior: "smooth" });
              }}
            >
              <ClipboardList className="size-4" aria-hidden="true" />
              Começar planejamento
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <div className="planner-progress">
            <p className="planner-progress-title">Seu progresso</p>
            <p className="planner-progress-count">
              <strong>{effectiveCompleted.size}</strong> de {courses.length} disciplinas concluídas
            </p>
            <Progress value={(doneHours / totalHours) * 100} className="planner-progress-bar" />
            <div className="planner-progress-hours">
              <span>Carga horária concluída</span>
              <span className="tabular-nums">
                {doneHours}h / {totalHours}h
              </span>
            </div>
          </div>
        </header>

        <div className="planner-toolbar planner-theme">
          <div className="planner-course">
            <GraduationCap className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <p className="min-w-0 text-sm">
              <span className="planner-course-label">Curso</span>
              <span className="font-semibold">{activeCourse.name}</span>
            </p>
          </div>
          <div className="planner-toolbar-actions">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="planner-change-course">
                  Trocar curso
                  <span className="planner-change-course-icon" aria-hidden="true">
                    <ChevronDown />
                  </span>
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
            <label htmlFor="show-electives-flowchart" className="planner-electives">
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

        <div className="planner-source-note mt-4 flex items-center gap-2 text-xs text-muted-foreground">
          <ArrowDown className="size-3.5" aria-hidden="true" />
          Matriz fornecida no projeto ({courses.length} componentes). Confirme sempre a oferta no
          SIGAA.
        </div>

        <section id="planejamento" className="planning-section planner-theme mt-10 scroll-mt-6">
          <ol className="planning-steps" aria-label="Etapas do planejamento">
            {STEPS.map((label, index) => (
              <li key={label}>
                <button
                  type="button"
                  onClick={() => setStep(index)}
                  aria-current={step === index ? "step" : undefined}
                  disabled={index === 2 && !solution}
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
            <h2 className="mb-2 text-xl font-bold tracking-tight">{STEPS[step]}</h2>
            <p className="mb-6 max-w-prose text-sm text-muted-foreground">
              {step === 0 &&
                "Marque tudo que você já pagou. Suas marcações ficam salvas neste navegador."}
              {step === 1 && "Defina a quantidade e a composição exatas da próxima grade."}
              {step === 2 && RESULT_DESCRIPTION}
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
                maxCourses={maxCourses}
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
                courseName={activeCourse.name}
                onPlanB={(code) => run([code])}
                onEdit={() => setStep(1)}
                onOpenCourse={setSelected}
              />
            )}

            {step < 2 && (
              <div className="planning-navigation">
                {step > 0 && (
                  <Button variant="outline" onClick={() => setStep(step - 1)}>
                    Voltar
                  </Button>
                )}
                {step === 0 && (
                  <Button onClick={() => setStep(1)}>
                    Continuar
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                )}
                {step === 1 && (
                  <Button className="gap-2" disabled={Boolean(warning)} onClick={() => run()}>
                    <ClipboardList className="size-4" aria-hidden="true" />
                    Gerar recomendação
                  </Button>
                )}
                {step === 1 && warning && (
                  <span className="text-sm text-destructive">{warning}</span>
                )}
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
        recommended={recommended}
        reason={selected ? solution?.reasons[selected.code] : undefined}
        onOpenChange={(open) => !open && setSelected(null)}
      />
    </main>
  );
}
