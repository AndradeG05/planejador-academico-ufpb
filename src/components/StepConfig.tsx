import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { normalizeCode, readableName, type Course } from "@/lib/curriculum";
import { getCompositionTargets, MIN_COURSES, type SolverOptions } from "@/lib/solver";
import { cn } from "@/lib/utils";

interface Props {
  options: SolverOptions;
  maxCourses: number;
  onChange: (patch: Partial<SolverOptions>) => void;
  inferredPeriod: number;
  maxPeriod: number;
  availableCourses: Course[];
  warning: string | null;
}

export function StepConfig({
  options,
  maxCourses,
  onChange,
  inferredPeriod,
  maxPeriod,
  availableCourses,
  warning,
}: Props) {
  const courseQuantities = Array.from(
    { length: maxCourses - MIN_COURSES + 1 },
    (_, index) => MIN_COURSES + index,
  );
  const { electiveTarget, obligatoryTarget } = getCompositionTargets(options);

  const setDesiredCourses = (desiredCourses: number) => {
    onChange({
      desiredCourses,
      electiveCount: options.includeElectives
        ? Math.min(Math.max(1, options.electiveCount), desiredCourses)
        : 0,
    });
  };

  const setElectiveCount = (electiveCount: number) => {
    onChange({
      electiveCount: Math.min(options.desiredCourses, Math.max(1, electiveCount)),
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2">
          <Label className="text-sm font-semibold">Quantidade de disciplinas</Label>
          <p className="mt-1 text-xs text-muted-foreground">
            Escolha exatamente entre {MIN_COURSES} e {maxCourses} disciplinas.
          </p>
        </div>
        <div
          role="radiogroup"
          aria-label="Quantidade exata de disciplinas"
          className={cn(
            "grid max-w-sm gap-2",
            courseQuantities.length === 5 ? "grid-cols-5" : "grid-cols-4",
          )}
        >
          {courseQuantities.map((quantity) => {
            const active = options.desiredCourses === quantity;
            return (
              <Button
                key={quantity}
                type="button"
                role="radio"
                aria-checked={active}
                variant={active ? "default" : "outline"}
                onClick={() => setDesiredCourses(quantity)}
                className="text-base tabular-nums"
              >
                {quantity}
              </Button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <Label htmlFor="electives" className="text-sm font-semibold">
              Incluir optativas
            </Label>
            <p className="mt-1 text-xs text-muted-foreground">
              Optativas e componentes complementares contam na mesma cota.
            </p>
          </div>
          <Switch
            id="electives"
            checked={options.includeElectives}
            onCheckedChange={(checked) =>
              onChange({
                includeElectives: checked,
                electiveCount: checked ? 1 : 0,
              })
            }
          />
        </div>

        {options.includeElectives && (
          <div className="mt-5 border-t border-border pt-4">
            <Label className="text-sm font-semibold">Quantidade de optativas</Label>
            <div className="mt-2 flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Diminuir quantidade de optativas"
                disabled={options.electiveCount <= 1}
                onClick={() => setElectiveCount(options.electiveCount - 1)}
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  −
                </span>
              </Button>
              <output
                aria-live="polite"
                aria-label="Quantidade exata de optativas"
                className="min-w-12 text-center text-xl font-bold tabular-nums"
              >
                {options.electiveCount}
              </output>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Aumentar quantidade de optativas"
                disabled={options.electiveCount >= options.desiredCourses}
                onClick={() => setElectiveCount(options.electiveCount + 1)}
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  +
                </span>
              </Button>
              <span className="text-xs text-muted-foreground">
                de {options.desiredCourses} disciplinas
              </span>
            </div>
          </div>
        )}
      </div>

      <div aria-live="polite" className="text-sm">
        <span className="font-semibold">Resumo: </span>
        <span className="tabular-nums">
          {obligatoryTarget} {obligatoryTarget === 1 ? "obrigatória" : "obrigatórias"} +{" "}
          {electiveTarget} {electiveTarget === 1 ? "optativa" : "optativas"} ={" "}
          {options.desiredCourses} {options.desiredCourses === 1 ? "disciplina" : "disciplinas"}
        </span>
      </div>

      <Field
        label="Qual período você deseja planejar?"
        hint={"Inferido pelo progresso: " + inferredPeriod + "º."}
        value={options.currentPeriod + "º"}
      >
        <Slider
          value={[options.currentPeriod]}
          min={1}
          max={Math.max(maxPeriod, inferredPeriod)}
          step={1}
          aria-label="Qual período você deseja planejar?"
          onValueChange={([value]) => onChange({ currentPeriod: value ?? inferredPeriod })}
        />
      </Field>

      <Accordion type="single" collapsible className="rounded-xl border border-border bg-card px-4">
        <AccordionItem value="disciplinas-a-evitar" className="border-none">
          <AccordionTrigger className="text-sm font-semibold">
            Disciplinas a evitar (opcional)
          </AccordionTrigger>
          <AccordionContent>
            <p className="text-xs text-muted-foreground">
              Clique para excluir da recomendação. Somente disciplinas desbloqueadas aparecem aqui.
            </p>
            {availableCourses.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Nenhuma disciplina desbloqueada com as marcações atuais.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {availableCourses.map((course) => {
                  const code = normalizeCode(course.code);
                  const excluded = options.excludedCodes.includes(code);
                  return (
                    <button
                      key={course.code}
                      type="button"
                      aria-pressed={excluded}
                      onClick={() =>
                        onChange({
                          excludedCodes: excluded
                            ? options.excludedCodes.filter(
                                (candidateCode) => candidateCode !== code,
                              )
                            : [...options.excludedCodes, code],
                        })
                      }
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-xs transition-colors",
                        excluded
                          ? "border-destructive/40 bg-destructive/10 text-destructive line-through"
                          : "border-border bg-card text-muted-foreground hover:bg-secondary",
                      )}
                    >
                      {course.code} · {readableName(course.name).slice(0, 28)}
                    </button>
                  );
                })}
              </div>
            )}
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      {warning && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {warning}
        </p>
      )}
    </div>
  );
}

function Field({
  label,
  hint,
  value,
  children,
}: {
  label: string;
  hint: string;
  value: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <Label className="text-sm font-semibold">{label}</Label>
        <Badge variant="secondary" className="tabular-nums">
          {value}
        </Badge>
      </div>
      {children}
      <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
