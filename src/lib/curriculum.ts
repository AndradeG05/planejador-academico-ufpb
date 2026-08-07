export type CourseKind = "obrigatoria" | "optativa_obrigatoria" | "complementar";

export interface Course {
  code: string;
  name: string;
  /** 0 = optativas/complementares sem periodo recomendado */
  period: number;
  hours: number;
  kind: CourseKind | string;
  prerequisites: string[];
  equivalences: string[];
  /** Vazio na matriz fornecida: nao ha horarios informados. */
  schedule: string;
}

export const KIND_LABELS: Record<string, string> = {
  obrigatoria: "Obrigatória",
  optativa_obrigatoria: "Optativa obrigatória",
  complementar: "Complementar",
};

export function normalizeCode(code: string): string {
  return (code ?? "").trim().toUpperCase();
}

const LOWER_WORDS = new Set([
  "a",
  "e",
  "o",
  "as",
  "os",
  "da",
  "de",
  "do",
  "das",
  "dos",
  "em",
  "para",
  "por",
  "com",
  "no",
  "na",
]);

/** Capitalizacao legivel sem alterar o texto original de forma semantica. */
export function readableName(name: string): string {
  return name
    .toLocaleLowerCase("pt-BR")
    .split(/(\s+|-)/)
    .map((token, index) => {
      if (!/\w/.test(token)) return token;
      if (index > 0 && LOWER_WORDS.has(token)) return token;
      if (token.length <= 3 && /^[ivx]+$/.test(token)) return token.toUpperCase();
      return token.charAt(0).toLocaleUpperCase("pt-BR") + token.slice(1);
    })
    .join("");
}

export function shortName(name: string, max = 42): string {
  const readable = readableName(name);
  return readable.length > max ? `${readable.slice(0, max - 1).trimEnd()}…` : readable;
}

export function formatHours(hours: number): string {
  return `${hours}h`;
}
