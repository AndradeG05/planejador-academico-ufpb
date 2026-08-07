import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Minus, Plus, Maximize2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { KIND_LABELS, normalizeCode, shortName, type Course } from "@/lib/curriculum";
import { buildCourseGraph, getRelatedPath, type CourseGraphEdge } from "@/lib/prerequisites";
import { courseState, type CourseStatus } from "@/lib/status";
import { cn } from "@/lib/utils";

type Filter = "todas" | CourseStatus;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "todas", label: "Todas" },
  { key: "concluida", label: "Concluídas" },
  { key: "disponivel", label: "Disponíveis" },
  { key: "bloqueada", label: "Bloqueadas" },
  { key: "recomendada", label: "Recomendadas" },
];

const LEGEND = [
  { label: "Concluída", className: "bg-success" },
  { label: "Recomendada", className: "bg-recommend" },
  { label: "Obrigatória disponível", className: "bg-primary" },
  { label: "Optativa obrigatória", className: "bg-elective" },
  { label: "Complementar", className: "bg-complementary" },
  { label: "Bloqueada", className: "bg-blocked" },
];

const PATH_LEGEND = [
  { label: "Pré-requisito", className: "bg-cyan-300" },
  { label: "Disciplina selecionada", className: "bg-slate-100 ring-2 ring-white/35" },
  { label: "Desbloqueada por ela", className: "bg-emerald-400" },
];

const BOTTOM_PADDING = 48;
const MAX_COURSES_PER_SUBCOLUMN = 8;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.4;
const ZOOM_STEP = 0.08;
const PAN_MARGIN = 100;
const DRAG_TOLERANCE = 5;

interface Props {
  courses: Course[];
  showElectives: boolean;
  layoutKey: string;
  completed: Set<string>;
  recommended: Set<string>;
  onSelect: (course: Course) => void;
  selectedCode: string | null;
}

interface EdgePath extends CourseGraphEdge {
  d: string;
}

interface PeriodColumn {
  key: string;
  period: number;
  courses: Course[];
  subcolumnIndex: number;
  subcolumnCount: number;
}

interface ViewTransform {
  x: number;
  y: number;
  scale: number;
}

interface ContentSize {
  width: number;
  height: number;
}

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  moved: boolean;
}

type PathRelation = "selected" | "ancestor" | "descendant" | "unrelated" | "none";

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function constrainViewTransform(
  transform: ViewTransform,
  viewport: ContentSize,
  content: ContentSize,
): ViewTransform {
  const scale = clamp(transform.scale, MIN_ZOOM, MAX_ZOOM);
  const scaledWidth = content.width * scale;
  const scaledHeight = content.height * scale;

  const x =
    scaledWidth <= viewport.width
      ? (viewport.width - scaledWidth) / 2
      : clamp(transform.x, PAN_MARGIN - scaledWidth, viewport.width - PAN_MARGIN);
  const y =
    scaledHeight <= viewport.height
      ? (viewport.height - scaledHeight) / 2
      : clamp(transform.y, PAN_MARGIN - scaledHeight, viewport.height - PAN_MARGIN);

  return { x, y, scale };
}

function balancedSubcolumns(courses: Course[]): Course[][] {
  if (courses.length === 0) return [];
  const columnCount = Math.ceil(courses.length / MAX_COURSES_PER_SUBCOLUMN);
  const baseSize = Math.floor(courses.length / columnCount);
  const columnsWithExtraCourse = courses.length % columnCount;
  const columns: Course[][] = [];
  let offset = 0;

  for (let index = 0; index < columnCount; index += 1) {
    const size = baseSize + (index < columnsWithExtraCourse ? 1 : 0);
    columns.push(courses.slice(offset, offset + size));
    offset += size;
  }

  return columns;
}

function darkCourseVisual(course: Course, status: CourseStatus): string {
  if (status === "concluida") return "border-success bg-success text-success-foreground";
  if (status === "recomendada") return "border-recommend bg-recommend text-recommend-foreground";
  if (status === "bloqueada") return "border-slate-500 bg-slate-700 text-slate-100";
  if (course.kind === "optativa_obrigatoria")
    return "border-elective bg-elective text-primary-foreground";
  if (course.kind === "complementar")
    return "border-complementary bg-complementary text-primary-foreground";
  return "border-primary bg-primary text-primary-foreground";
}

export function Flowchart({
  courses,
  showElectives,
  layoutKey,
  completed,
  recommended,
  onSelect,
  selectedCode,
}: Props) {
  const isMobile = useIsMobile();
  const markerPrefix = useId().replace(/:/g, "");
  const [filter, setFilter] = useState<Filter>("todas");
  const [viewTransform, setViewTransform] = useState<ViewTransform>({ x: 0, y: 0, scale: 1 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);
  const [focusedCode, setFocusedCode] = useState<string | null>(null);
  const [pinnedCode, setPinnedCode] = useState<string | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const fittedLayoutKeyRef = useRef<string | null>(null);
  const viewTransformRef = useRef(viewTransform);
  const sizeRef = useRef<ContentSize>({ width: 0, height: 0 });
  const dragSessionRef = useRef<DragSession | null>(null);
  const panFrameRef = useRef(0);
  const pendingPanRef = useRef<ViewTransform | null>(null);
  const [paths, setPaths] = useState<EdgePath[]>([]);
  const [size, setSize] = useState<ContentSize>({ width: 0, height: 0 });

  const visibleCourses = useMemo(() => {
    const coursesByKind = showElectives
      ? courses
      : courses.filter((course) => course.kind === "obrigatoria");
    if (filter === "todas") return coursesByKind;
    return coursesByKind.filter(
      (course) => courseState(course, completed, recommended).status === filter,
    );
  }, [courses, showElectives, filter, completed, recommended]);
  const graph = useMemo(() => buildCourseGraph(visibleCourses), [visibleCourses]);
  const activePathCode = hoveredCode ?? focusedCode ?? pinnedCode;
  const relatedPath = useMemo(
    () => (activePathCode ? getRelatedPath(activePathCode, graph) : null),
    [activePathCode, graph],
  );

  const periods = useMemo<PeriodColumn[]>(() => {
    const map = new Map<number, Course[]>();
    for (const course of visibleCourses)
      map.set(course.period, [...(map.get(course.period) ?? []), course]);
    const ordered = Array.from(map.keys()).sort((a, b) => a - b);
    // Periodos regulares primeiro; periodo 0 fica como coluna final.
    const withoutZero = ordered.filter((p) => p > 0);
    const regularColumns = withoutZero.map((period) => ({
      key: `period-${period}`,
      period,
      courses: (map.get(period) ?? [])
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      subcolumnIndex: 0,
      subcolumnCount: 1,
    }));
    const optionalCourses = (map.get(0) ?? [])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    const optionalSubcolumns = balancedSubcolumns(optionalCourses);

    return [
      ...regularColumns,
      ...optionalSubcolumns.map((columnCourses, index) => ({
        key: `optional-${index}`,
        period: 0,
        courses: columnCourses,
        subcolumnIndex: index,
        subcolumnCount: optionalSubcolumns.length,
      })),
    ];
  }, [visibleCourses]);

  const applyViewTransform = useCallback(
    (nextTransform: ViewTransform, contentSize = sizeRef.current) => {
      const viewport = viewportRef.current;
      if (!viewport || contentSize.width <= 0 || contentSize.height <= 0) return;
      const constrained = constrainViewTransform(
        nextTransform,
        { width: viewport.clientWidth, height: viewport.clientHeight },
        contentSize,
      );
      viewTransformRef.current = constrained;
      setViewTransform((current) =>
        current.x === constrained.x &&
        current.y === constrained.y &&
        current.scale === constrained.scale
          ? current
          : constrained,
      );
    },
    [],
  );

  const fitToView = useCallback((contentSize = sizeRef.current) => {
    const viewport = viewportRef.current;
    if (!viewport || contentSize.width <= 0 || contentSize.height <= 0) return;
    const viewportWidth = viewport.clientWidth;
    const viewportHeight = viewport.clientHeight;
    const fittedScale = clamp(
      Math.min(viewportWidth / contentSize.width, viewportHeight / contentSize.height) * 0.92,
      MIN_ZOOM,
      1,
    );
    const fitted = {
      x: (viewportWidth - contentSize.width * fittedScale) / 2,
      y: (viewportHeight - contentSize.height * fittedScale) / 2,
      scale: fittedScale,
    };
    viewTransformRef.current = fitted;
    setViewTransform(fitted);
  }, []);

  const zoomAtPoint = useCallback(
    (requestedScale: number, pointerX: number, pointerY: number) => {
      const current = viewTransformRef.current;
      const nextScale = clamp(Number(requestedScale.toFixed(2)), MIN_ZOOM, MAX_ZOOM);
      if (nextScale === current.scale) return;
      const worldX = (pointerX - current.x) / current.scale;
      const worldY = (pointerY - current.y) / current.scale;
      applyViewTransform({
        x: pointerX - worldX * nextScale,
        y: pointerY - worldY * nextScale,
        scale: nextScale,
      });
    },
    [applyViewTransform],
  );

  const zoomFromCenter = useCallback(
    (direction: -1 | 1) => {
      const viewport = viewportRef.current;
      if (!viewport) return;
      zoomAtPoint(
        viewTransformRef.current.scale + direction * ZOOM_STEP,
        viewport.clientWidth / 2,
        viewport.clientHeight / 2,
      );
    },
    [zoomAtPoint],
  );

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target;
    if (
      event.button !== 0 ||
      !event.isPrimary ||
      (target instanceof Element &&
        target.closest("[data-flowchart-interactive], button, a, input, select, textarea"))
    ) {
      return;
    }

    const current = viewTransformRef.current;
    dragSessionRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: current.x,
      originY: current.y,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
  }, []);

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragSessionRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const deltaX = event.clientX - drag.startX;
      const deltaY = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(deltaX, deltaY) < DRAG_TOLERANCE) return;

      drag.moved = true;
      event.preventDefault();
      pendingPanRef.current = {
        x: drag.originX + deltaX,
        y: drag.originY + deltaY,
        scale: viewTransformRef.current.scale,
      };
      if (panFrameRef.current) return;
      panFrameRef.current = window.requestAnimationFrame(() => {
        panFrameRef.current = 0;
        const pending = pendingPanRef.current;
        pendingPanRef.current = null;
        if (pending) applyViewTransform(pending);
      });
    },
    [applyViewTransform],
  );

  const finishPointerDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragSessionRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (panFrameRef.current) {
        window.cancelAnimationFrame(panFrameRef.current);
        panFrameRef.current = 0;
      }
      const pending = pendingPanRef.current;
      pendingPanRef.current = null;
      if (pending) applyViewTransform(pending);
      dragSessionRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      setIsDragging(false);
    },
    [applyViewTransform],
  );

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY === 0) return;
      const bounds = viewport.getBoundingClientRect();
      zoomAtPoint(
        viewTransformRef.current.scale + (event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP),
        event.clientX - bounds.left,
        event.clientY - bounds.top,
      );
    };

    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleWheel);
  }, [zoomAtPoint]);

  useEffect(() => {
    if (!pinnedCode) return;

    const clearPinnedPath = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !sectionRef.current?.contains(target)) {
        setPinnedCode(null);
      }
    };

    document.addEventListener("pointerdown", clearPinnedPath, true);
    return () => document.removeEventListener("pointerdown", clearPinnedPath, true);
  }, [pinnedCode]);

  useEffect(() => {
    if (!isMobile) setPinnedCode(null);
  }, [isMobile]);

  useEffect(() => {
    setHoveredCode(null);
    setFocusedCode(null);
    setPinnedCode(null);
  }, [layoutKey]);

  useLayoutEffect(() => {
    const compute = (forceFit = false) => {
      const container = innerRef.current;
      const viewport = viewportRef.current;
      if (!container || !viewport) return;

      // offsetWidth/offsetHeight medem somente o conteudo em fluxo. O SVG absoluto
      // nao participa da medida e, por isso, nao consegue perpetuar uma altura antiga.
      const contentWidth = container.offsetWidth;
      const contentHeight = container.offsetHeight;
      const nextSize = { width: contentWidth, height: contentHeight };
      const sizeChanged =
        sizeRef.current.width !== contentWidth || sizeRef.current.height !== contentHeight;
      sizeRef.current = nextSize;
      setSize((current) =>
        current.width === contentWidth && current.height === contentHeight ? current : nextSize,
      );

      const base = container.getBoundingClientRect();
      const scale = base.width / (contentWidth || 1) || 1;
      const next: EdgePath[] = [];
      for (const [edgeIndex, edge] of graph.edges.entries()) {
        const a = cardRefs.current.get(edge.from);
        const b = cardRefs.current.get(edge.to);
        if (!a || !b) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const x1 = (ra.right - base.left) / scale;
        const y1 = (ra.top + ra.height / 2 - base.top) / scale;
        const y2 = (rb.top + rb.height / 2 - base.top) / scale;
        const movesForward = rb.left >= ra.right - 1;
        const x2 = ((movesForward ? rb.left : rb.right) - base.left) / scale;

        if (movesForward) {
          const mid = (x1 + x2) / 2;
          next.push({
            ...edge,
            d: `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`,
          });
        } else {
          const laneX = Math.max(x1, x2) + 28 + (edgeIndex % 3) * 8;
          next.push({
            ...edge,
            d: `M ${x1} ${y1} C ${laneX} ${y1}, ${laneX} ${y2}, ${x2} ${y2}`,
          });
        }
      }
      setPaths(next);

      if (forceFit || sizeChanged || fittedLayoutKeyRef.current !== layoutKey) {
        fittedLayoutKeyRef.current = layoutKey;
        fitToView(nextSize);
      } else {
        applyViewTransform(viewTransformRef.current, nextSize);
      }
    };

    compute();
    const contentObserver = new ResizeObserver(() => compute());
    const viewportObserver = new ResizeObserver(() => compute(true));
    if (innerRef.current) contentObserver.observe(innerRef.current);
    if (viewportRef.current) viewportObserver.observe(viewportRef.current);
    const handleResize = () => compute(true);
    window.addEventListener("resize", handleResize);
    return () => {
      contentObserver.disconnect();
      viewportObserver.disconnect();
      window.removeEventListener("resize", handleResize);
    };
  }, [applyViewTransform, fitToView, graph, filter, completed, recommended, layoutKey]);

  useEffect(
    () => () => {
      if (panFrameRef.current) window.cancelAnimationFrame(panFrameRef.current);
    },
    [],
  );

  return (
    <section
      ref={sectionRef}
      aria-label="Fluxograma curricular"
      className="surface-card overflow-hidden"
      data-active-course-path={activePathCode ?? undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
        <div role="group" aria-label="Filtrar disciplinas" className="flex flex-wrap gap-1.5">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={filter === item.key}
              onClick={() => {
                setFilter(item.key);
                setHoveredCode(null);
                setFocusedCode(null);
                setPinnedCode(null);
              }}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                filter === item.key
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-secondary",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label="Diminuir zoom"
            title="Afastar fluxograma"
            className="min-h-10 min-w-10 sm:min-h-9 sm:min-w-9"
            disabled={viewTransform.scale <= MIN_ZOOM}
            onClick={() => zoomFromCenter(-1)}
          >
            <Minus className="size-4" />
          </Button>
          <span className="w-12 text-center text-xs tabular-nums text-muted-foreground">
            {Math.round(viewTransform.scale * 100)}%
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Aumentar zoom"
            title="Aproximar fluxograma"
            className="min-h-10 min-w-10 sm:min-h-9 sm:min-w-9"
            disabled={viewTransform.scale >= MAX_ZOOM}
            onClick={() => zoomFromCenter(1)}
          >
            <Plus className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-label="Ajustar"
            title="Enquadrar todo o fluxograma"
            className="min-h-10 gap-1.5 sm:min-h-9"
            onClick={() => fitToView()}
          >
            <Maximize2 className="size-4" />
            Ajustar
          </Button>
        </div>
      </div>

      <div className="flowchart-canvas">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/10 px-4 py-2.5 text-slate-300">
          {PATH_LEGEND.map((item) => (
            <span key={item.label} className="flex items-center gap-1.5 text-[11px]">
              <span className={cn("size-2.5 rounded-full", item.className)} aria-hidden="true" />
              {item.label}
            </span>
          ))}
          <span className="w-full text-[10px] text-slate-400 sm:ml-auto sm:w-auto">
            Arraste o fundo para navegar e use a roda para zoom. No celular, toque na disciplina
            para destacar e novamente para abrir.
          </span>
        </div>

        <div
          ref={viewportRef}
          className={cn(
            "relative h-[clamp(520px,72vh,800px)] touch-none select-none overflow-hidden",
            isDragging ? "cursor-grabbing" : "cursor-grab",
          )}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointerDrag}
          onPointerCancel={finishPointerDrag}
          onLostPointerCapture={finishPointerDrag}
          data-flowchart-viewport
          data-layout-key={layoutKey}
          data-view-x={viewTransform.x}
          data-view-y={viewTransform.y}
          data-view-scale={viewTransform.scale}
          data-dragging={isDragging || undefined}
        >
          <div
            ref={innerRef}
            className="absolute left-0 top-0 flex w-max items-start gap-10 will-change-transform"
            style={{
              transform: `translate3d(${viewTransform.x}px, ${viewTransform.y}px, 0) scale(${viewTransform.scale})`,
              transformOrigin: "0 0",
              paddingBottom: BOTTOM_PADDING,
            }}
            data-flowchart-inner
            data-canvas-width={size.width}
            data-canvas-height={size.height}
            data-visible-course-count={visibleCourses.length}
          >
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 z-0 overflow-visible"
              width={size.width}
              height={size.height}
            >
              <defs>
                <marker
                  id={`${markerPrefix}-neutral`}
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto"
                >
                  <path d="M 0 0 L 8 4 L 0 8 z" fill="#94a3b8" opacity="0.45" />
                </marker>
                <marker
                  id={`${markerPrefix}-ancestor`}
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="8"
                  markerHeight="8"
                  orient="auto"
                >
                  <path d="M 0 0 L 8 4 L 0 8 z" fill="#67e8f9" />
                </marker>
                <marker
                  id={`${markerPrefix}-descendant`}
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="8"
                  markerHeight="8"
                  orient="auto"
                >
                  <path d="M 0 0 L 8 4 L 0 8 z" fill="#34d399" />
                </marker>
              </defs>

              {paths.map((path) => {
                const edgeRelation = relatedPath?.ancestorEdges.has(path.key)
                  ? "ancestor"
                  : relatedPath?.descendantEdges.has(path.key)
                    ? "descendant"
                    : "unrelated";
                const marker =
                  !relatedPath || edgeRelation === "unrelated" ? "neutral" : edgeRelation;
                return (
                  <path
                    key={path.key}
                    d={path.d}
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    markerEnd={`url(#${markerPrefix}-${marker})`}
                    data-edge-key={path.key}
                    data-path-relation={relatedPath ? edgeRelation : "none"}
                    className={cn(
                      !relatedPath && "text-slate-400 opacity-30",
                      relatedPath && edgeRelation === "ancestor" && "text-cyan-300 opacity-95",
                      relatedPath && edgeRelation === "descendant" && "text-emerald-400 opacity-95",
                      relatedPath &&
                        edgeRelation === "unrelated" &&
                        "text-slate-500 opacity-[0.12]",
                    )}
                    strokeWidth={edgeRelation === "unrelated" ? 1.25 : 2.5}
                  />
                );
              })}
            </svg>

            {periods.map((column) => {
              const items = column.courses;
              return (
                <div
                  key={column.key}
                  className="relative z-10 w-56 shrink-0"
                  data-flowchart-column
                  data-period={column.period}
                  data-subcolumn-index={column.subcolumnIndex}
                  data-subcolumn-count={column.subcolumnCount}
                >
                  <h3
                    className="sticky top-0 mb-2 rounded-md border border-white/10 bg-slate-900/90 px-2.5 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-200 shadow-sm backdrop-blur-sm"
                    data-flowchart-interactive
                  >
                    {column.period === 0
                      ? column.subcolumnCount > 1
                        ? `Optativas e complementares ${column.subcolumnIndex + 1}/${column.subcolumnCount}`
                        : "Optativas e complementares"
                      : `${column.period}º período`}
                  </h3>
                  <div className="flex flex-col gap-2">
                    {items.length === 0 && (
                      <p className="rounded-md border border-dashed border-slate-600 bg-slate-900/65 px-2 py-3 text-xs text-slate-400">
                        Nada neste filtro.
                      </p>
                    )}
                    {items.map((course) => {
                      const code = normalizeCode(course.code);
                      const state = courseState(course, completed, recommended);
                      let relation: PathRelation = "none";
                      if (relatedPath) {
                        if (relatedPath.selectedCode === code) relation = "selected";
                        else if (relatedPath.ancestors.has(code)) relation = "ancestor";
                        else if (relatedPath.descendants.has(code)) relation = "descendant";
                        else relation = "unrelated";
                      }
                      const isPinned = pinnedCode === code;
                      return (
                        <button
                          key={course.code}
                          type="button"
                          ref={(node) => {
                            if (node) cardRefs.current.set(code, node);
                            else cardRefs.current.delete(code);
                          }}
                          onPointerEnter={(event) => {
                            if (event.pointerType === "mouse") setHoveredCode(code);
                          }}
                          onPointerLeave={(event) =>
                            event.pointerType === "mouse" &&
                            setHoveredCode((current) => (current === code ? null : current))
                          }
                          onFocus={() => setFocusedCode(code)}
                          onBlur={() =>
                            setFocusedCode((current) => (current === code ? null : current))
                          }
                          onClick={() => {
                            if (isMobile && !isPinned) {
                              setPinnedCode(code);
                              return;
                            }
                            onSelect(course);
                          }}
                          aria-label={`${course.code} ${course.name}. ${state.status}.`}
                          aria-pressed={isMobile ? isPinned : undefined}
                          data-course-code={code}
                          data-course-status={state.status}
                          data-path-relation={relation}
                          data-flowchart-interactive
                          className={cn(
                            "relative z-10 w-full rounded-lg border p-2.5 text-left shadow-sm backdrop-blur-[1px] transition-[opacity,transform,box-shadow,border-color,filter] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lg focus-visible:z-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--flowchart-background)]",
                            darkCourseVisual(course, state.status),
                            relation === "selected" && "z-30 scale-[1.025] ring-2 ring-white/90",
                            relation === "ancestor" && "z-20 ring-2 ring-cyan-300/90",
                            relation === "descendant" && "z-20 ring-2 ring-emerald-400/90",
                            relation === "unrelated" && "opacity-[0.35] saturate-50",
                            relation === "none" &&
                              selectedCode === code &&
                              "ring-2 ring-ring ring-offset-2 ring-offset-[var(--flowchart-background)]",
                          )}
                        >
                          <span className="block text-[10px] font-medium opacity-80">
                            {course.code}
                          </span>
                          <span className="mt-0.5 block text-xs font-semibold leading-snug">
                            {shortName(course.name, 52)}
                          </span>
                          <span className="mt-1 block text-[10px] opacity-80">
                            {course.hours}h · {KIND_LABELS[course.kind] ?? course.kind}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border bg-secondary/50 px-4 py-3">
        {LEGEND.map((item) => (
          <span
            key={item.label}
            className="flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            <span className={cn("size-2.5 rounded-full", item.className)} aria-hidden="true" />
            {item.label}
          </span>
        ))}
      </div>
    </section>
  );
}
