import type { Course } from "./curriculum";
import { createResultPdf, type PdfFonts } from "./result-pdf";
import type { Solution } from "./solver";

let fontPromise: Promise<PdfFonts> | undefined;

async function loadFont(file: string): Promise<string> {
  const response = await fetch(`${import.meta.env.BASE_URL}fonts/${file}`);
  if (!response.ok) throw new Error("Não foi possível carregar a fonte do PDF.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function loadFonts(): Promise<PdfFonts> {
  fontPromise ??= Promise.all([
    loadFont("space-grotesk-400.ttf"),
    loadFont("space-grotesk-700.ttf"),
  ])
    .then(([regular, bold]) => ({ regular, bold }))
    .catch((error: unknown) => {
      fontPromise = undefined;
      throw error;
    });
  return fontPromise;
}

export async function downloadResultPdf(
  solution: Solution,
  courses: Course[],
  courseName: string,
): Promise<void> {
  const pdf = createResultPdf(solution, courses, courseName, await loadFonts());
  const courseSlug = courseName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  await pdf.save(`grade-recomendada-${courseSlug}.pdf`, { returnPromise: true });
}
