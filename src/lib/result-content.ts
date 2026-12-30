import { getCompositionTargets, MIN_COURSES, type Solution } from "./solver";

export const RESULT_DESCRIPTION =
  "Confira a grade sugerida e confirme a oferta e os horários no SIGAA.";

export const RESULT_STATUS_LABELS = {
  aproximacao: "Busca interrompida pelo limite de segurança",
  inviavel: "Configuração inviável",
  sem_candidatas: "Sem disciplinas candidatas",
} as const;

export const RECOMMENDATION_OBJECTIVE =
  "liberar o maior número de novas obrigatórias após aprovação na grade. Em caso de empate, vale a maior soma de prioridades.";

export const PRIORITY_FORMULA = [
  "+1000 obrigatória",
  "+500 pendente de período anterior",
  "+100 por obrigatória na cadeia de dependências diretas e indiretas",
  "+300 pré-requisito direto de disciplina avançada",
  "+200 gargalo na cadeia curricular",
  "+100 está no período atual",
  "+75 × períodos de atraso",
  "+50 optativa obrigatória",
  "+10 complementar",
] as const;

export const OPTIMIZATION_EXPLANATION =
  "A busca por Branch and Bound conta cada nova obrigatória uma vez, desde que todos os seus pré-requisitos sejam atendidos. Persistindo o empate em pontos, a busca prefere a menor soma dos períodos, depois os códigos e os nomes em ordem alfabética. A carga horária é informativa.";

export function unlockSummary(solution: Solution): string {
  const count = solution.newlyUnlocked.length;
  if (!count) return "Esta grade não libera novas obrigatórias de imediato.";
  return count === 1
    ? "1 nova obrigatória liberada após aprovação na grade"
    : `${count} novas obrigatórias liberadas após aprovação na grade`;
}

export function resultConstraints(solution: Solution): string[] {
  const { obligatoryTarget, electiveTarget } = getCompositionTargets(solution.options);
  return [
    `Exatamente ${solution.options.desiredCourses} disciplinas (limite do sistema: ${MIN_COURSES} a ${solution.maxCourses})`,
    `Exatamente ${obligatoryTarget} obrigatórias`,
    `Exatamente ${electiveTarget} optativas ou complementares`,
    solution.inProgress.length
      ? "Os pré-requisitos consideram as aprovações simuladas e os créditos já obtidos."
      : "Pré-requisitos já concluídos antes da matrícula, inclusive por equivalência",
    "Uma única vaga por conjunto de disciplinas equivalentes",
    solution.options.excludedCodes.length
      ? "Excluídas por você: " + solution.options.excludedCodes.join(", ")
      : "Nenhuma disciplina excluída",
    "Conflitos de horário não são avaliados porque a matriz não informa horários.",
  ];
}

export function executionSummary(solution: Solution): string {
  const stats = solution.stats;
  return (
    `Nós visitados ${stats.visitedNodes} · Podas por limite ${stats.prunedByBound} · ` +
    `Podas por disponibilidade ${stats.prunedByAvailability}`
  );
}
