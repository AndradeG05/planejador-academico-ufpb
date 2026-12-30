const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const projectRoot = process.cwd();
const originalResolveFilename = Module._resolveFilename;

function loadTypeScriptModule(module, filename) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      sourceMap: false,
    },
    fileName: filename,
  });
  module._compile(compiled.outputText, filename);
}

require.extensions[".ts"] = loadTypeScriptModule;
require.extensions[".tsx"] = loadTypeScriptModule;
Module._resolveFilename = function resolveFilename(request, parent, isMain, options) {
  const resolvedRequest = request.startsWith("@/")
    ? path.join(projectRoot, "src", request.slice(2))
    : request;
  return originalResolveFilename.call(this, resolvedRequest, parent, isMain, options);
};

const { CURRICULUM, CDIA_CURRICULUM_INFO } = require("../src/data/curriculum.ts");
const {
  COMPUTER_SCIENCE_CURRICULUM,
  COMPUTER_SCIENCE_CURRICULUM_INFO,
} = require("../src/data/curriculum-ciencia-computacao.ts");
const {
  COMPUTER_ENGINEERING_CURRICULUM,
  COMPUTER_ENGINEERING_CURRICULUM_INFO,
} = require("../src/data/curriculum-engenharia-computacao.ts");
const {
  availableCourses,
  blockedCourses,
  expandCompletedByEquivalence,
  missingPrerequisites,
  priorityBreakdown,
} = require("../src/lib/prerequisites.ts");
const { normalizeCode } = require("../src/lib/curriculum.ts");
const {
  getCompositionTargets,
  getMaxCourses,
  solveCsp,
  validateOptions,
} = require("../src/lib/solver.ts");
const { resultConstraints } = require("../src/lib/result-content.ts");
const { solveLpRelaxation } = require("../src/lib/simplex.ts");
const { courseRelationStyle, edgePathLayer } = require("../src/lib/flowchart-presentation.ts");

function course(code, overrides = {}) {
  return {
    code,
    name: code,
    period: 1,
    hours: 60,
    kind: "obrigatoria",
    prerequisites: [],
    equivalences: [],
    schedule: "",
    ...overrides,
  };
}

function options(overrides = {}) {
  return {
    desiredCourses: 4,
    includeElectives: false,
    electiveCount: 0,
    currentPeriod: 1,
    excludedCodes: [],
    ...overrides,
  };
}

test("mantém opacas as disciplinas não relacionadas sem alterar as arestas", () => {
  const style = courseRelationStyle("unrelated");

  assert.equal(style.opacity, undefined);
  assert.equal(style.filter, "brightness(0.55) saturate(0.5)");
});

test("coloca apenas arestas relacionadas na camada acima dos cartões", () => {
  assert.equal(edgePathLayer("ancestor", true), "foreground");
  assert.equal(edgePathLayer("descendant", true), "foreground");
  assert.equal(edgePathLayer("unrelated", true), "background");
  assert.equal(edgePathLayer("ancestor", false), "background");
});

test("normaliza códigos de forma estável", () => {
  assert.equal(normalizeCode("  gdinf0107 "), "GDINF0107");
  assert.equal(normalizeCode(""), "");
  assert.equal(normalizeCode(null), "");
});

test("valida opções e composição de disciplinas", () => {
  assert.equal(
    validateOptions(options({ desiredCourses: 3 })),
    "A quantidade de disciplinas deve ser um número inteiro entre 4 e 7.",
  );
  assert.equal(
    validateOptions(options({ desiredCourses: 8 })),
    "A quantidade de disciplinas deve ser um número inteiro entre 4 e 7.",
  );
  assert.equal(
    validateOptions(options({ includeElectives: true, electiveCount: 0 })),
    "A quantidade de optativas deve ficar entre 1 e o total de disciplinas.",
  );
  assert.equal(validateOptions(options({ includeElectives: true, electiveCount: 4 })), null);
  assert.deepEqual(getCompositionTargets(options({ includeElectives: true, electiveCount: 1 })), {
    electiveTarget: 1,
    obligatoryTarget: 3,
  });
});

test("permite oito disciplinas somente em Engenharia da Computação", () => {
  const eight = options({ desiredCourses: 8 });
  assert.equal(getMaxCourses("engenharia-computacao"), 8);
  assert.equal(validateOptions(eight, "engenharia-computacao"), null);
  assert.equal(
    validateOptions(options({ desiredCourses: 9 }), "engenharia-computacao"),
    "A quantidade de disciplinas deve ser um número inteiro entre 4 e 8.",
  );

  for (const courseId of ["ciencia-computacao", "ciencia-dados-ia", "desconhecido", undefined]) {
    assert.equal(getMaxCourses(courseId), 7);
    assert.equal(
      validateOptions(eight, courseId),
      "A quantidade de disciplinas deve ser um número inteiro entre 4 e 7.",
    );
    assert.equal(validateOptions(options({ desiredCourses: 7 }), courseId), null);
  }
});

test("recomenda exatamente oito disciplinas de Engenharia com a composição solicitada", () => {
  const completed = COMPUTER_ENGINEERING_CURRICULUM.filter((item) => item.period === 1).map(
    (item) => item.code,
  );
  const result = solveCsp(
    COMPUTER_ENGINEERING_CURRICULUM,
    completed,
    options({ desiredCourses: 8, includeElectives: true, electiveCount: 1, currentPeriod: 2 }),
    "engenharia-computacao",
  );
  assert.equal(result.status, "otimo");
  assert.equal(result.selected.length, 8);
  assert.equal(result.selected.filter((item) => item.kind === "obrigatoria").length, 7);
  assert.equal(result.maxCourses, 8);
  assert.equal(resultConstraints(result)[0], "Exatamente 8 disciplinas (limite do sistema: 4 a 8)");

  const effectiveCompleted = expandCompletedByEquivalence(
    COMPUTER_ENGINEERING_CURRICULUM,
    completed,
  );
  for (const item of result.selected) {
    assert.deepEqual(missingPrerequisites(item, effectiveCompleted), []);
    assert.ok(!effectiveCompleted.has(normalizeCode(item.code)));
  }
});

test("mantém o limite de sete disciplinas no cálculo e no resultado dos outros cursos", () => {
  for (const [curriculum, courseId] of [
    [CURRICULUM, "ciencia-dados-ia"],
    [COMPUTER_SCIENCE_CURRICULUM, "ciencia-computacao"],
  ]) {
    const result = solveCsp(curriculum, [], options({ desiredCourses: 8 }), courseId);
    assert.equal(result.status, "inviavel");
    assert.equal(result.selected.length, 0);
    assert.equal(result.maxCourses, 7);
    assert.equal(
      resultConstraints(result)[0],
      "Exatamente 8 disciplinas (limite do sistema: 4 a 7)",
    );
  }
});

test("calcula pré-requisitos, equivalências, disponíveis e bloqueadas", () => {
  const courses = [
    course("A", { equivalences: ["legacy-a"] }),
    course("B", { prerequisites: ["A"] }),
    course("C", { prerequisites: ["UNKNOWN"] }),
  ];
  const completed = expandCompletedByEquivalence(courses, [" legacy-a "]);

  assert.ok(completed.has("A"));
  assert.deepEqual(missingPrerequisites(courses[1], completed), []);
  assert.deepEqual(
    availableCourses(courses, completed).map((item) => item.code),
    ["B"],
  );
  assert.deepEqual(blockedCourses(courses, completed), { C: ["UNKNOWN"] });
});

test("preserva a fórmula de pontuação e identifica optativas", () => {
  const courses = [
    course("LATE", { period: 1 }),
    course("ELECTIVE", { kind: "optativa_obrigatoria", period: 2 }),
    course("COMPLEMENT", { kind: "complementar", period: 2 }),
  ];
  const priorities = priorityBreakdown(courses, new Set(), 2);

  assert.equal(priorities.LATE.obrigatoria, 1000);
  assert.equal(priorities.LATE.pendentePeriodoAnterior, 500);
  assert.equal(priorities.LATE.periodosDeAtraso, 75);
  assert.equal(priorities.ELECTIVE.optativaObrigatoria, 50);
  assert.equal(priorities.COMPLEMENT.complementar, 10);
});

test("resolve optativas e aplica o desempate determinístico", () => {
  const courses = [
    course("Z", { period: 2 }),
    course("A", { period: 2 }),
    course("M", { period: 2 }),
    course("E", { period: 2, kind: "optativa_obrigatoria" }),
    course("F", { period: 2, kind: "optativa_obrigatoria" }),
  ];
  const result = solveCsp(
    courses,
    [],
    options({ desiredCourses: 4, includeElectives: true, electiveCount: 1, currentPeriod: 2 }),
  );

  assert.equal(result.status, "otimo");
  assert.deepEqual(
    result.selected.map((item) => item.code),
    ["A", "M", "Z", "E"],
  );
  assert.equal(result.selected.filter((item) => item.kind !== "obrigatoria").length, 1);
});

test("bloqueia histórico inconsistente antes de calcular uma grade", () => {
  const result = solveCsp(CURRICULUM, ["1103178"], options());
  assert.equal(result.status, "inviavel");
  assert.match(result.message, /1103178.*1103177/);
  assert.equal(result.stats.visitedNodes, 0);
  assert.deepEqual(result.selected, []);
});

test("impede marcar dependentes juntos e retirar uma matéria ainda necessária", () => {
  const { changeCompleted } = require("../src/lib/prerequisites.ts");
  const chain = [course("A"), course("B"), course("C", { prerequisites: ["A", "B"] })];
  assert.deepEqual(changeCompleted(chain, [], ["A", "B", "C"], true), ["A", "B"]);
  assert.deepEqual(changeCompleted(chain, ["A"], ["C"], true), ["A"]);
  assert.deepEqual(changeCompleted(chain, ["A", "B"], ["C"], true), ["A", "B", "C"]);
  assert.match(changeCompleted(chain, ["A", "B", "C"], ["B"], false), /C.*B/);
  assert.deepEqual(changeCompleted(chain, ["A", "B", "C"], ["B", "C"], false), ["A"]);
});

test("equivalências não ocupam duas vagas nem contam horas em dobro", () => {
  const { computeDegreeProgress } = require("../src/lib/curriculum.ts");
  const { changeCompleted } = require("../src/lib/prerequisites.ts");
  const pair = ["1107200", "GDCOC0079"];
  const cs = COMPUTER_ENGINEERING_CURRICULUM;
  assert.equal(changeCompleted(cs, [], pair, true).length, 1);
  const progress = computeDegreeProgress(
    cs,
    expandCompletedByEquivalence(cs, pair),
    COMPUTER_ENGINEERING_CURRICULUM_INFO,
  );
  assert.equal(progress.electiveDone, 60);
  const onlyFour = cs.filter((c) => [...pair, "1103177", "1107248"].includes(c.code));
  const result = solveCsp(onlyFour, [], options({ includeElectives: true, electiveCount: 2 }));
  assert.equal(result.status, "inviavel");
  assert.equal(result.stats.visitedNodes, 0);
});

test("prioriza obrigatórias realmente liberadas após aprovação na grade", () => {
  const completed = CURRICULUM.filter((c) => c.period > 0 && c.period < 3).map((c) => c.code);
  const result = solveCsp(CURRICULUM, completed, options({ currentPeriod: 3 }));
  assert.deepEqual(result.selected.map((c) => c.code).sort(), [
    "1103232",
    "1107186",
    "DINF00078",
    "GDCOC0102",
  ]);
  assert.equal(result.newlyUnlocked.length, 9);
  assert.equal(result.totalPriority, 7900);
});

// Enumeração independente da poda e dos cálculos de liberação do solucionador.
function combinations(items, size, start = 0, selected = []) {
  if (!size) return [selected];
  const result = [];
  for (let i = start; i <= items.length - size; i++) {
    result.push(...combinations(items, size - 1, i + 1, [...selected, items[i]]));
  }
  return result;
}

function exhaustive(courses, done, config) {
  const before = expandCompletedByEquivalence(courses, done);
  const excluded = expandCompletedByEquivalence(courses, config.excludedCodes);
  const eligible = courses.filter(
    (c) =>
      !before.has(c.code) && !excluded.has(c.code) && c.prerequisites.every((p) => before.has(p)),
  );
  const aliases = new Map(
    eligible.map((c) => [c.code, expandCompletedByEquivalence(courses, [c.code])]),
  );
  const blocked = courses.filter(
    (c) =>
      c.kind === "obrigatoria" &&
      !before.has(c.code) &&
      c.prerequisites.some((p) => !before.has(p)),
  );
  const priorities = priorityBreakdown(courses, before, config.currentPeriod);
  const required = combinations(
    eligible.filter((c) => c.kind === "obrigatoria"),
    config.desiredCourses - config.electiveCount,
  );
  const optional = combinations(
    eligible.filter((c) => c.kind !== "obrigatoria"),
    config.electiveCount,
  );
  let best = null,
    count = 0;
  for (const a of required)
    for (const b of optional) {
      const grade = [...a, ...b];
      if (grade.some((c, i) => grade.slice(0, i).some((p) => aliases.get(p.code).has(c.code))))
        continue;
      count++;
      const after = new Set(before);
      for (const c of grade) for (const alias of aliases.get(c.code)) after.add(alias);
      const unlocked = blocked
        .filter((c) => !after.has(c.code) && c.prerequisites.every((p) => after.has(p)))
        .map((c) => c.code)
        .sort();
      const points = grade.reduce((sum, c) => sum + priorities[c.code].total, 0);
      const periods = grade.reduce((sum, c) => sum + (c.period || 999), 0);
      const codes = grade
        .map((c) => c.code)
        .sort()
        .join("|");
      if (
        !best ||
        (unlocked.length - best.unlocked.length ||
          points - best.points ||
          best.periods - periods ||
          best.codes.localeCompare(codes)) > 0
      ) {
        best = { unlocked, points, periods, codes };
      }
    }
  return { count, best };
}

function checkExact(courses, done, config, id) {
  const { count, best } = exhaustive(courses, done, config);
  const actual = solveCsp(courses, done, config, id);
  const label = JSON.stringify({ id, ...config });
  assert.equal(actual.status, "otimo", label);
  assert.deepEqual(actual.newlyUnlocked.map((c) => c.code).sort(), best.unlocked, label);
  assert.equal(actual.totalPriority, best.points, label);
  assert.equal(
    actual.selected
      .map((c) => c.code)
      .sort()
      .join("|"),
    best.codes,
    label,
  );
  return { actual, count };
}

test("confere por enumeração as grades de quatro disciplinas dos três cursos", () => {
  let total = 0;
  for (const [id, courses] of [
    ["ciencia-dados-ia", CURRICULUM],
    ["ciencia-computacao", COMPUTER_SCIENCE_CURRICULUM],
    ["engenharia-computacao", COMPUTER_ENGINEERING_CURRICULUM],
  ]) {
    for (const currentPeriod of [1, 2, 3, 4]) {
      const done = courses
        .filter((c) => c.period > 0 && c.period < currentPeriod)
        .map((c) => c.code);
      for (const electiveCount of [0, 1]) {
        const config = options({
          currentPeriod,
          electiveCount,
          includeElectives: electiveCount > 0,
        });
        const { count } = checkExact(courses, done, config, id);
        total += count;
      }
    }
  }
  assert.equal(total, 152423);
});

test("desempata equivalências pelo código e exclui o grupo no Plano B", () => {
  const courses = COMPUTER_ENGINEERING_CURRICULUM.filter((c) =>
    ["1103177", "1107248", "1103118", "GDLPL0063", "1403153"].includes(c.code),
  );
  const config = options({ includeElectives: true, electiveCount: 1 });
  checkExact(courses, [], config, "engenharia-computacao");
  const alternative = solveCsp(courses, [], { ...config, excludedCodes: ["1403153"] });
  assert.equal(alternative.status, "inviavel");
  assert.equal(alternative.stats.visitedNodes, 0);
});

test("Simplex não declara ótimo se o limite interromper os pivôs", () => {
  const result = solveLpRelaxation(
    [10, -57, -9, -24],
    [
      [0.5, -5.5, -2.5, 9],
      [0.5, -1.5, -0.5, 1],
      [1, 0, 0, 0],
    ],
    [0, 0, 1],
  );
  assert.equal(result.status, "iteration_limit");
});

test("não usa uma aprovação prevista como pré-requisito no mesmo semestre", () => {
  const courses = [
    course("A", { equivalences: ["LEGADO"] }),
    course("B"),
    course("C"),
    course("D"),
    course("E"),
    course("AB", { prerequisites: ["LEGADO", "B"] }),
    course("FUTURA", { prerequisites: ["AB"] }),
    course("OPT", { kind: "complementar", prerequisites: ["A"] }),
  ];
  const result = solveCsp(courses, [], options());
  assert.ok(result.selected.every((item) => !item.prerequisites.length));
  assert.deepEqual(
    result.newlyUnlocked.map((item) => item.code),
    ["AB"],
  );
  const planB = solveCsp(courses, [], options({ excludedCodes: ["LEGADO"] }));
  assert.deepEqual(planB.newlyUnlocked, []);
  assert.deepEqual(
    planB.selected.map((item) => item.code),
    ["B", "C", "D", "E"],
  );
  const withCredit = solveCsp(courses, ["LEGADO", "B"], options());
  assert.ok(withCredit.selected.some((item) => item.code === "AB"));
  assert.deepEqual(
    withCredit.newlyUnlocked.map((item) => item.code),
    ["FUTURA"],
  );
});

test("verifica opções, exclusões e vagas antes de pontuar as disciplinas", () => {
  const courses = ["A", "B", "C", "D"].map((code) => course(code));
  for (const overrides of [
    { currentPeriod: 0 },
    { currentPeriod: 1.5 },
    { electiveCount: 1 },
    { includeElectives: true, electiveCount: 1 },
    { excludedCodes: ["A"] },
  ]) {
    const result = solveCsp(courses, [], options(overrides));
    assert.equal(result.status, "inviavel");
    assert.equal(result.stats.visitedNodes, 0);
    assert.deepEqual(result.priorities, {});
    assert.deepEqual(result.selected, []);
  }
});

test("distingue casos sem candidatas e casos inviáveis", () => {
  const four = [course("A"), course("B"), course("C"), course("D")];
  const noCandidates = solveCsp(four, ["A", "B", "C", "D"], options());
  const insufficient = solveCsp(four.slice(0, 3), [], options());

  assert.equal(noCandidates.status, "sem_candidatas");
  assert.equal(insufficient.status, "inviavel");
});

test("cobre Simplex ótimo, ilimitado, inviável e dimensões inválidas", () => {
  const bounded = solveLpRelaxation(
    [1, 1],
    [
      [1, 0],
      [0, 1],
    ],
    [2, 2],
  );
  assert.equal(bounded.status, "optimal");
  assert.equal(bounded.objectiveValue, 4);
  assert.deepEqual(bounded.solution, [2, 2]);

  assert.equal(solveLpRelaxation([1], [], []).status, "unbounded");
  assert.equal(solveLpRelaxation([1], [[1]], [-1]).status, "infeasible");
  assert.throws(() => solveLpRelaxation([1], [], [1]), /Dimensões/);
});

test("resolve o empate de 30 candidatas no primeiro nó com desempate por código", () => {
  const courses = Array.from({ length: 30 }, (_, index) =>
    course(`C${String(index + 1).padStart(2, "0")}`),
  );
  const result = solveCsp(courses, [], options({ desiredCourses: 7 }));

  assert.equal(result.status, "otimo");
  assert.equal(result.stats.visitedNodes, 1);
  assert.deepEqual(
    result.selected.map((c) => c.code),
    ["C01", "C02", "C03", "C04", "C05", "C06", "C07"],
  );
});

function assertCurriculumIntegrity(name, courses) {
  const codes = courses.map((item) => normalizeCode(item.code));
  const codeSet = new Set(codes);
  assert.equal(codeSet.size, courses.length, `${name}: códigos duplicados`);

  for (const item of courses) {
    assert.match(item.code, /\S/, `${name}: código vazio`);
    assert.ok(
      Number.isInteger(item.period) && item.period >= 0,
      `${name}: período inválido em ${item.code}`,
    );
    assert.ok(
      Number.isInteger(item.hours) && item.hours > 0,
      `${name}: carga horária inválida em ${item.code}`,
    );
    for (const prerequisite of item.prerequisites) {
      assert.ok(
        codeSet.has(normalizeCode(prerequisite)),
        `${name}: pré-requisito inexistente ${prerequisite}`,
      );
    }
    const equivalences = item.equivalences.map(normalizeCode);
    assert.equal(
      new Set(equivalences).size,
      equivalences.length,
      `${name}: equivalência duplicada em ${item.code}`,
    );
    assert.ok(
      !equivalences.includes(normalizeCode(item.code)),
      `${name}: equivalência circular em ${item.code}`,
    );
  }

  const state = new Map();
  function visit(code) {
    const current = state.get(code) || 0;
    assert.notEqual(current, 1, `${name}: referência circular em ${code}`);
    if (current === 2) return;
    state.set(code, 1);
    const item = courses.find((candidate) => normalizeCode(candidate.code) === code);
    for (const prerequisite of item.prerequisites) visit(normalizeCode(prerequisite));
    state.set(code, 2);
  }
  for (const code of codes) visit(code);
}

test("mantém a integridade dos três currículos", () => {
  assertCurriculumIntegrity("CDIA", CURRICULUM);
  assertCurriculumIntegrity("Ciência da Computação", COMPUTER_SCIENCE_CURRICULUM);
  assertCurriculumIntegrity("Engenharia de Computação", COMPUTER_ENGINEERING_CURRICULUM);
});

test("confere as recomendações iniciais dos três currículos", () => {
  const cases = [
    [CURRICULUM, ["1107136", "1107137", "1103177", "1103118"], "CDIA"],
    [
      COMPUTER_SCIENCE_CURRICULUM,
      ["1107136", "1107259", "1103118", "DINF00046"],
      "Ciência da Computação",
    ],
    [
      COMPUTER_ENGINEERING_CURRICULUM,
      ["1103177", "1107248", "1103118", "GDSCO0062"],
      "Engenharia de Computação",
    ],
  ];

  for (const [curriculum, expected, name] of cases) {
    const result = solveCsp(curriculum, [], options());
    assert.equal(result.status, "otimo", name);
    assert.deepEqual(
      result.selected.map((item) => item.code),
      expected,
      name,
    );
  }
});

test("restaura acentuação acadêmica em readableName preservando numerais romanos", () => {
  const { readableName } = require("../src/lib/curriculum.ts");

  assert.equal(
    readableName("CALCULO VETORIAL E GEOMETRIA ANALITICA"),
    "Cálculo Vetorial e Geometria Analítica",
  );
  assert.equal(readableName("INTRODUCAO AO COMPUTADOR"), "Introdução ao Computador");
  assert.equal(
    readableName("ANALISE MULTIVARIADA E APRENDIZAGEM NAO SUPERVISIONADA"),
    "Análise Multivariada e Aprendizagem Não Supervisionada",
  );
  assert.equal(
    readableName("CALCULO DIFERENCIAL E INTEGRAL III"),
    "Cálculo Diferencial e Integral III",
  );
  assert.equal(
    readableName("SISTEMAS DE INFORMAÇÃO E DECISÃO"),
    "Sistemas de Informação e Decisão",
  );
});

test("calcula progresso de integralização pelo PPC limitando excesso de optativas", () => {
  const { computeDegreeProgress } = require("../src/lib/curriculum.ts");

  assert.equal(CDIA_CURRICULUM_INFO.curriculumCode, "0012020");
  assert.equal(CDIA_CURRICULUM_INFO.minimumTotalHours, 3000);
  assert.equal(CDIA_CURRICULUM_INFO.minimumElectiveHours, 360);
  assert.equal(CDIA_CURRICULUM_INFO.minimumFlexibleHours, 150);

  const electiveCodes = CURRICULUM.filter((c) => c.kind === "optativa_obrigatoria")
    .slice(0, 8)
    .map((c) => c.code);
  const progress = computeDegreeProgress(CURRICULUM, new Set(electiveCodes), CDIA_CURRICULUM_INFO);

  assert.equal(progress.obligatoryRequired, 2490);
  assert.equal(progress.obligatoryDone, 0);
  assert.equal(progress.electiveDone, 480);
  assert.equal(progress.electiveRequired, 360);
  assert.equal(progress.integralizedHours, 360);
  assert.equal(progress.minimumTotalHours, 3000);

  const ccZero = computeDegreeProgress(
    COMPUTER_SCIENCE_CURRICULUM,
    new Set(),
    COMPUTER_SCIENCE_CURRICULUM_INFO,
  );
  assert.equal(ccZero.minimumTotalHours, 3270);
  assert.equal(ccZero.obligatoryRequired, 2820);

  const ecZero = computeDegreeProgress(
    COMPUTER_ENGINEERING_CURRICULUM,
    new Set(),
    COMPUTER_ENGINEERING_CURRICULUM_INFO,
  );
  assert.equal(ecZero.minimumTotalHours, 3735);
  assert.equal(ecZero.obligatoryRequired, 3315);
});

test("lista disciplinas diretamente destravadas por uma matéria", () => {
  const { getDependentCourses } = require("../src/lib/prerequisites.ts");

  const dependents = getDependentCourses(CURRICULUM, "1103177");
  assert.ok(dependents.length >= 1);
  assert.ok(dependents.some((course) => course.code === "1103178"));
});
