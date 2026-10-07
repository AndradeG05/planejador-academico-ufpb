import { getCompositionTargets, MAX_COURSES, MIN_COURSES, type Solution } from "./solver";

export const RESULT_DESCRIPTION =
  "Veja abaixo sua grade ideal para o próximo semestre. Volte ao fluxograma para melhor visualização!";

export const RESULT_STATUS_LABELS = {
  aproximacao: "Busca interrompida pelo limite de segurança",
  inviavel: "Configuração inviável",
  sem_candidatas: "Sem disciplinas candidatas",
} as const;

export const RECOMMENDATION_OBJECTIVE =
  "maximizar a soma das prioridades entre as grades que respeitam exatamente a composição solicitada.";

export const PRIORITY_FORMULA = [
  "+1000 obrigatória",
  "+500 pendente de período anterior",
  "+100 × disciplinas futuras destravadas",
  "+300 pré-requisito direto de disciplina avançada",
  "+200 gargalo na cadeia curricular",
  "+100 está no período atual",
  "+75 × períodos de atraso",
  "+50 optativa obrigatória",
  "+10 complementar",
] as const;

export const OPTIMIZATION_EXPLANATION =
  "Otimização realizada com CSP + Branch and Bound, utilizando Simplex internamente para calcular limites superiores. A carga horária é somada somente após a escolha e não influencia a solução.";

export function resultConstraints(solution: Solution): string[] {
  const { obligatoryTarget, electiveTarget } = getCompositionTargets(solution.options);
  return [
    `Exatamente ${solution.options.desiredCourses} disciplinas (limite do sistema: ${MIN_COURSES} a ${MAX_COURSES})`,
    `Exatamente ${obligatoryTarget} obrigatórias`,
    `Exatamente ${electiveTarget} optativas ou complementares`,
    "Todos os pré-requisitos atendidos (equivalências contam como concluídas)",
    solution.options.excludedCodes.length
      ? "Excluídas por você: " + solution.options.excludedCodes.join(", ")
      : "Nenhuma disciplina excluída",
    "Conflitos de horário não são avaliados porque a matriz não informa horários.",
  ];
}

export function executionSummary(solution: Solution): string {
  const stats = solution.stats;
  return (
    `Execução: ${stats.visitedNodes} nós visitados · ${stats.prunedByBound} podas por limite · ` +
    `${stats.prunedByAvailability} podas por disponibilidade · ` +
    `${stats.prunedByComposition} podas por composição · ` +
    `${stats.lpRelaxationsSolved} relaxações resolvidas · ` +
    `${stats.simplexIterations} iterações do Simplex.`
  );
}
