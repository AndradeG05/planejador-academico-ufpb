import { jsPDF } from "jspdf";

import { KIND_LABELS, normalizeCode, readableName, type Course } from "./curriculum";
import {
  executionSummary,
  OPTIMIZATION_EXPLANATION,
  PRIORITY_FORMULA,
  RECOMMENDATION_OBJECTIVE,
  RESULT_DESCRIPTION,
  RESULT_STATUS_LABELS,
  resultConstraints,
  unlockSummary,
} from "./result-content";
import { isElective, type Solution } from "./solver";

export interface PdfFonts {
  regular: string;
  bold: string;
}

const INK = "#233d36";
const GREEN = "#17675f";
const MUTED = "#50685f";
const LINE = "#c9dcd3";
const FONT = "SpaceGrotesk";

function plainText(value: string): string {
  return Array.from(value)
    .filter((character) => character.charCodeAt(0) >= 32 || "\t\n\r".includes(character))
    .join("")
    .replace(/\p{Dash_Punctuation}/gu, "-");
}

/** Formats the current result; it never reruns or changes the recommendation. */
export function createResultPdf(
  solution: Solution,
  courses: Course[],
  courseName: string,
  fonts: PdfFonts,
): jsPDF {
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
  pdf.addFileToVFS("SpaceGrotesk-Regular.ttf", fonts.regular);
  pdf.addFont("SpaceGrotesk-Regular.ttf", FONT, "normal");
  pdf.addFileToVFS("SpaceGrotesk-Bold.ttf", fonts.bold);
  pdf.addFont("SpaceGrotesk-Bold.ttf", FONT, "bold");
  pdf.setProperties({
    title: "Resultado - " + plainText(courseName),
    subject: "Grade recomendada e explicação do planejamento curricular",
    creator: "Planejador de grade curricular",
  });

  const margin = 18;
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const contentWidth = width - margin * 2;
  const bottom = height - 20;
  let y = margin;

  function setType(size: number, bold = false, color = INK) {
    pdf.setFont(FONT, bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color);
  }

  function newPage() {
    pdf.addPage();
    setType(9, true, GREEN);
    pdf.text("Resultado - Planejador de grade curricular", margin, 13);
    pdf.setDrawColor(LINE);
    pdf.setLineWidth(0.25);
    pdf.line(margin, 17, width - margin, 17);
    y = 25;
  }

  function ensureSpace(required: number) {
    if (y + required > bottom) newPage();
  }

  function linesOf(text: string, size: number, bold = false): string[] {
    setType(size, bold);
    return pdf.splitTextToSize(plainText(text), contentWidth) as string[];
  }

  function paragraph(text: string, size = 10, bold = false, color = INK, gap = 3) {
    const lines = linesOf(text, size, bold);
    const lineHeight = size * 0.352778 * 1.45;
    if (lines.length * lineHeight <= bottom - 25) ensureSpace(lines.length * lineHeight);
    for (const line of lines) {
      ensureSpace(lineHeight);
      setType(size, bold, color);
      pdf.text(line, margin, y, { baseline: "top" });
      y += lineHeight;
    }
    y += gap;
  }

  function heading(text: string) {
    const headingHeight = linesOf(text, 14, true).length * 14 * 0.352778 * 1.45 + 8;
    ensureSpace(headingHeight + 18);
    y += 4;
    paragraph(text, 14, true, GREEN, 4);
  }

  function separator() {
    pdf.setDrawColor(LINE);
    pdf.setLineWidth(0.25);
    pdf.line(margin, y, width - margin, y);
    y += 6;
  }

  setType(24, true, GREEN);
  pdf.text("Resultado", margin, y, { baseline: "top" });
  y += 13;
  paragraph(courseName, 12, true, INK, 4);
  paragraph(RESULT_DESCRIPTION, 10, false, MUTED, 6);
  if (solution.inProgress.length) {
    paragraph(
      "Esta simulação pressupõe aprovação em " +
        solution.inProgress.map((c) => readableName(c.name)).join(", ") +
        ".",
      10,
      true,
      GREEN,
      5,
    );
  }

  if (solution.status !== "otimo") {
    heading(RESULT_STATUS_LABELS[solution.status]);
    paragraph(solution.message);
  }

  if (solution.selected.length > 0) {
    const electiveCount = solution.selected.filter(isElective).length;
    const metrics = [
      ["Disciplinas", String(solution.selected.length)],
      ["Obrigatórias", String(solution.selected.length - electiveCount)],
      ["Optativas", String(electiveCount)],
      ["Carga horária total", solution.totalHours + "h"],
    ];
    ensureSpace(30);
    const cellWidth = contentWidth / metrics.length;
    pdf.setFillColor("#eaf4ef");
    pdf.roundedRect(margin, y, contentWidth, 24, 2, 2, "F");
    metrics.forEach(([label, value], index) => {
      const x = margin + cellWidth * index + 4;
      setType(8, false, MUTED);
      pdf.text(label!, x, y + 5, { baseline: "top" });
      setType(17, true, GREEN);
      pdf.text(value!, x, y + 11, { baseline: "top" });
    });
    y += 31;

    heading("Disciplinas recomendadas");
    for (const course of solution.selected) {
      const name = readableName(course.name);
      const period = course.period === 0 ? "Sem período fixo" : course.period + "º período";
      const kind = KIND_LABELS[course.kind] ?? course.kind;
      const points = solution.priorities[course.code]?.total ?? 0;
      const metadata = `${course.hours}h · ${period} · ${kind} · ${points} pts`;
      const titleHeight = linesOf(name, 12, true).length * 6.14;
      const metadataHeight = linesOf(metadata, 9).length * 4.61;
      const reason = "Por quê: " + (solution.reasons[course.code] ?? "");
      const reasonHeight = linesOf(reason, 10).length * 5.12;
      ensureSpace(Math.min(21 + titleHeight + metadataHeight + reasonHeight, bottom - 25));
      paragraph(course.code, 8, false, MUTED, 1);
      paragraph(name, 12, true, INK, 2);
      paragraph(metadata, 9, false, GREEN, 3);
      paragraph(reason);
      separator();
    }
    heading(unlockSummary(solution));
    for (const course of solution.newlyUnlocked) {
      paragraph(course.code + " - " + readableName(course.name), 10, false, INK, 2);
    }
  }

  heading("Como chegamos nesta recomendação?");
  paragraph("Objetivo: " + RECOMMENDATION_OBJECTIVE);
  ensureSpace(24);
  paragraph("Fórmula de prioridade por disciplina", 11, true, INK, 3);
  for (const formula of PRIORITY_FORMULA) paragraph(formula, 10, false, INK, 1);

  ensureSpace(24);
  y += 4;
  paragraph("Restrições aplicadas", 11, true, INK, 3);
  for (const constraint of resultConstraints(solution)) paragraph("- " + constraint);
  paragraph(`Período atual considerado: ${solution.currentPeriod}º.`);
  paragraph(OPTIMIZATION_EXPLANATION);
  paragraph(executionSummary(solution), 9, false, MUTED, 4);

  const blocked = Object.entries(solution.blocked);
  if (blocked.length > 0) {
    heading(`Disciplinas bloqueadas (${blocked.length})`);
    const names = new Map(courses.map((course) => [normalizeCode(course.code), course]));
    const nameOf = (code: string) => {
      const course = names.get(normalizeCode(code));
      return course ? course.code + " - " + readableName(course.name) : code;
    };
    for (const [code, missing] of blocked) {
      const name = nameOf(code);
      const prerequisites = "Faltam: " + missing.map(nameOf).join("; ");
      ensureSpace(
        Math.min(
          linesOf(name, 10, true).length * 5.12 + linesOf(prerequisites, 9).length * 4.61 + 11,
          bottom - 25,
        ),
      );
      paragraph(name, 10, true, INK, 2);
      paragraph(prerequisites, 9, false, MUTED, 3);
      separator();
    }
  }

  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page);
    pdf.setDrawColor(LINE);
    pdf.line(margin, height - 15, width - margin, height - 15);
    setType(8, false, MUTED);
    pdf.text("Planejador de grade curricular", margin, height - 10);
    pdf.text(`Página ${page} de ${pages}`, width - margin, height - 10, { align: "right" });
  }
  return pdf;
}
