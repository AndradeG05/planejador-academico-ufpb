import {
  COMPUTER_SCIENCE_CURRICULUM,
  COMPUTER_SCIENCE_CURRICULUM_INFO,
} from "./curriculum-ciencia-computacao";
import {
  COMPUTER_ENGINEERING_CURRICULUM,
  COMPUTER_ENGINEERING_CURRICULUM_INFO,
} from "./curriculum-engenharia-computacao";

/** Registro pronto para alimentar o seletor do Planejador Acadêmico. */
export const UFPB_CURRICULA = {
  "ciencia-computacao": {
    info: COMPUTER_SCIENCE_CURRICULUM_INFO,
    courses: COMPUTER_SCIENCE_CURRICULUM,
  },
  "engenharia-computacao": {
    info: COMPUTER_ENGINEERING_CURRICULUM_INFO,
    courses: COMPUTER_ENGINEERING_CURRICULUM,
  },
} as const;

export type UfpbCurriculumId = keyof typeof UFPB_CURRICULA;
