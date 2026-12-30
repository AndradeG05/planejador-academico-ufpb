const TOLERANCE = 1e-9;
const MAX_ITERATIONS = 10000;

export interface LPResult {
  status: "optimal" | "unbounded" | "infeasible" | "iteration_limit";
  objectiveValue: number;
  solution: number[];
  iterations: number;
}

export function solveLpRelaxation(c: number[], A: number[][], b: number[]): LPResult {
  const numVariables = c.length;
  const numConstraints = A.length;

  if (b.length !== numConstraints) throw new Error("Dimensões de A e b incompatíveis.");
  if (A.some((row) => row.length !== numVariables))
    throw new Error("Dimensões de A e c incompatíveis.");
  if (b.some((rhs) => rhs < -TOLERANCE))
    return {
      status: "infeasible",
      objectiveValue: 0,
      solution: new Array<number>(numVariables).fill(0),
      iterations: 0,
    };
  if (numVariables === 0)
    return { status: "optimal", objectiveValue: 0, solution: [], iterations: 0 };
  if (numConstraints === 0) {
    const unbounded = c.some((coef) => coef > TOLERANCE);
    return {
      status: unbounded ? "unbounded" : "optimal",
      objectiveValue: unbounded ? Infinity : 0,
      solution: new Array<number>(numVariables).fill(0),
      iterations: 0,
    };
  }

  const tableau = buildTableau(c, A, b);
  let iterations = 0;

  for (;;) {
    const pivotCol = choosePivotColumn(tableau);
    if (pivotCol === null) {
      return {
        status: "optimal",
        objectiveValue: objectiveValueOf(tableau),
        solution: extractSolution(tableau, numVariables, numConstraints),
        iterations,
      };
    }
    const pivotRow = choosePivotRow(tableau, pivotCol);
    if (pivotRow === null) {
      return {
        status: "unbounded",
        objectiveValue: Infinity,
        solution: new Array<number>(numVariables).fill(0),
        iterations,
      };
    }
    if (iterations >= MAX_ITERATIONS) {
      return {
        status: "iteration_limit",
        objectiveValue: objectiveValueOf(tableau),
        solution: extractSolution(tableau, numVariables, numConstraints),
        iterations,
      };
    }
    pivot(tableau, pivotRow, pivotCol);
    iterations += 1;
  }
}

function rowAt(tableau: number[][], index: number): number[] {
  return tableau[index] as number[];
}

function valueAt(tableau: number[][], row: number, col: number): number {
  return rowAt(tableau, row)[col] as number;
}

function objectiveValueOf(tableau: number[][]): number {
  const objective = rowAt(tableau, tableau.length - 1);
  return objective[objective.length - 1] as number;
}

function buildTableau(c: number[], A: number[][], b: number[]): number[][] {
  const m = A.length;
  const tableau: number[][] = [];
  for (let i = 0; i < m; i += 1) {
    const slack = new Array<number>(m).fill(0);
    slack[i] = 1;
    tableau.push([...(A[i] as number[]), ...slack, b[i] as number]);
  }
  tableau.push([...c.map((v) => -v), ...new Array<number>(m).fill(0), 0]);
  return tableau;
}

function choosePivotColumn(tableau: number[][]): number | null {
  const objective = rowAt(tableau, tableau.length - 1);
  let best = -TOLERANCE;
  let index: number | null = null;
  for (let j = 0; j < objective.length - 1; j += 1) {
    const value = objective[j] as number;
    if (value < best) {
      best = value;
      index = j;
    }
  }
  return index;
}

function choosePivotRow(tableau: number[][], col: number): number | null {
  let bestRatio = Infinity;
  let index: number | null = null;
  for (let i = 0; i < tableau.length - 1; i += 1) {
    const row = rowAt(tableau, i);
    const coefficient = row[col] as number;
    if (coefficient > TOLERANCE) {
      const ratio = (row[row.length - 1] as number) / coefficient;
      if (ratio < bestRatio - TOLERANCE) {
        bestRatio = ratio;
        index = i;
      }
    }
  }
  return index;
}

function pivot(tableau: number[][], row: number, col: number): void {
  const pivotValue = valueAt(tableau, row, col);
  tableau[row] = rowAt(tableau, row).map((value) => value / pivotValue);
  const pivotRow = rowAt(tableau, row);
  for (let i = 0; i < tableau.length; i += 1) {
    if (i === row) continue;
    const current = rowAt(tableau, i);
    const factor = current[col] as number;
    if (Math.abs(factor) < TOLERANCE) continue;
    tableau[i] = current.map((value, j) => value - factor * (pivotRow[j] as number));
  }
}

function extractSolution(
  tableau: number[][],
  numVariables: number,
  numConstraints: number,
): number[] {
  const solution = new Array<number>(numVariables).fill(0);
  for (let j = 0; j < numVariables; j += 1) {
    let pivotRow: number | null = null;
    let isBasic = true;
    for (let i = 0; i < numConstraints; i += 1) {
      const value = valueAt(tableau, i, j);
      if (Math.abs(value - 1) < 1e-7) {
        if (pivotRow !== null) {
          isBasic = false;
          break;
        }
        pivotRow = i;
      } else if (Math.abs(value) > 1e-7) {
        isBasic = false;
        break;
      }
    }
    if (isBasic && pivotRow !== null) {
      const row = rowAt(tableau, pivotRow);
      solution[j] = row[row.length - 1] as number;
    }
  }
  return solution;
}
