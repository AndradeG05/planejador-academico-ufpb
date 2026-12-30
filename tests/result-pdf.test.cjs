const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  });
  module._compile(compiled.outputText, filename);
};

const { CURRICULUM } = require("../src/data/curriculum.ts");
const { COMPUTER_SCIENCE_CURRICULUM } = require("../src/data/curriculum-ciencia-computacao.ts");
const {
  COMPUTER_ENGINEERING_CURRICULUM,
} = require("../src/data/curriculum-engenharia-computacao.ts");
const { solveCsp } = require("../src/lib/solver.ts");
const { createResultPdf } = require("../src/lib/result-pdf.ts");

const fonts = {
  regular: fs.readFileSync("public/fonts/space-grotesk-400.ttf").toString("base64"),
  bold: fs.readFileSync("public/fonts/space-grotesk-700.ttf").toString("base64"),
};
const options = {
  desiredCourses: 4,
  includeElectives: false,
  electiveCount: 0,
  currentPeriod: 1,
  excludedCodes: [],
};

test("exporta PDFs paginados dos três cursos sem modificar a grade ou os dados", () => {
  for (const [name, courses] of [
    ["Ciência de Dados e Inteligência Artificial", CURRICULUM],
    ["Ciência da Computação", COMPUTER_SCIENCE_CURRICULUM],
    ["Engenharia da Computação", COMPUTER_ENGINEERING_CURRICULUM],
  ]) {
    const solution = solveCsp(courses, [], options);
    const before = JSON.stringify({ solution, courses });
    const pdf = createResultPdf(solution, courses, name, fonts);
    const output = Buffer.from(pdf.output("arraybuffer"));

    assert.equal(output.subarray(0, 5).toString(), "%PDF-");
    assert.ok(pdf.getNumberOfPages() > 1, "o conteúdo completo deve ser paginado");
    assert.equal(JSON.stringify({ solution, courses }), before);
  }
});

test("exporta resultados inviáveis e textos longos sem exigir uma grade selecionada", () => {
  const solution = solveCsp(CURRICULUM, [], {
    ...options,
    includeElectives: true,
    electiveCount: 4,
    excludedCodes: CURRICULUM.map((course) => course.code),
  });
  assert.equal(solution.selected.length, 0);
  solution.message = "Configuração inviável. Revise as disciplinas concluídas. ".repeat(80);
  const before = JSON.stringify(solution);
  const pdf = createResultPdf(solution, CURRICULUM, "Ciência de Dados", fonts);

  assert.ok(pdf.getNumberOfPages() > 1);
  assert.equal(JSON.stringify(solution), before);
  assert.ok(pdf.output("arraybuffer").byteLength > 0);
});
