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

const { CURRICULUM } = require("../src/data/curriculum.ts");
const { COMPUTER_SCIENCE_CURRICULUM } = require("../src/data/curriculum-ciencia-computacao.ts");
const {
  COMPUTER_ENGINEERING_CURRICULUM,
} = require("../src/data/curriculum-engenharia-computacao.ts");
const {
  availableCourses,
  blockedCourses,
  expandCompletedByEquivalence,
  missingPrerequisites,
  priorityBreakdown,
} = require("../src/lib/prerequisites.ts");
const { normalizeCode } = require("../src/lib/curriculum.ts");
const { getCompositionTargets, solveCsp, validateOptions } = require("../src/lib/solver.ts");
const { solveLpRelaxation } = require("../src/lib/simplex.ts");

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

test("executa Branch and Bound com limite Simplex e status de aproximação", () => {
  const courses = Array.from({ length: 30 }, (_, index) =>
    course(`C${String(index + 1).padStart(2, "0")}`),
  );
  const result = solveCsp(courses, [], options({ desiredCourses: 7 }));

  assert.equal(result.status, "aproximacao");
  assert.equal(result.stats.visitedNodes, 300000);
  assert.ok(result.stats.lpRelaxationsSolved > 0);
  assert.ok(result.stats.prunedByBound >= 0);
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

test("mantém as recomendações-base dos três currículos", () => {
  const cases = [
    [CURRICULUM, ["1107136", "1107137", "1103177", "1103118"], "CDIA"],
    [
      COMPUTER_SCIENCE_CURRICULUM,
      ["1107136", "1107259", "1103118", "DINF00046"],
      "Ciência da Computação",
    ],
    [
      COMPUTER_ENGINEERING_CURRICULUM,
      ["1103177", "GDINF0107", "1107248", "1103118"],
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
