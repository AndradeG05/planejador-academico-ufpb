![Interface do Planejador Acadêmico UFPB](docs/images/planejador-academico.jpg)

- # PT-BR

### Planejador Acadêmico UFPB

Desenvolvido por Giullie Andrade
Universidade Federal da Paraíba

## Acesse o planejador pelo navegador

[Abrir planejador](https://planejador-academico-ufpb.gradelab.workers.dev/)

### Objetivo

O objetivo do projeto é ajudar a visualizar fluxogramas curriculares e planejar, de maneira mais eficiente, o próximo período dos cursos de Ciência de Dados e Inteligência Artificial, Ciência da Computação e Engenharia da Computação.

A interface usa React e TypeScript.

### Como o planejador escolhe as disciplinas

O planejador parte das disciplinas que você já concluiu. Para marcar uma disciplina como concluída, é preciso cumprir os pré-requisitos ou seus equivalentes. Ao marcar um período inteiro, só valem as conclusões registradas antes do clique.

O planejador modela a grade como um problema de satisfação de restrições (CSP). Ele verifica pré-requisitos e equivalências, respeita as exclusões e mantém o número de obrigatórias e optativas que você escolheu.

O Branch and Bound busca a grade que libera mais obrigatórias após a aprovação nas disciplinas sugeridas. Cada nova obrigatória conta uma vez. Em caso de empate, vale a maior soma de prioridades, calculadas com base no tipo de disciplina, no período e no grafo de pré-requisitos.

Para calcular a pontuação máxima de uma grade parcial, o algoritmo preenche as vagas de cada tipo por ordem de prioridade. Assim, descarta combinações inviáveis ou sem chance de superar a melhor grade encontrada.

## Requisitos

- Use Node.js 22.13 ou mais recente da série 22, ou Node.js 24 em diante. As versões 20.19 e 22.12 atendem apenas a parte das dependências, incluindo o Vite.
- npm, incluído na instalação do Node.js.

Confira as versões instaladas.

```bash
node --version
npm --version
```

### Como rodar localmente

Execute os comandos na pasta que contém o `package.json`.

```bash
npm ci
npm run dev
```

Abra no navegador o endereço que aparece no terminal.

Se a política de execução do Windows bloquear o `npm` no PowerShell, use `npm.cmd`.

```powershell
npm.cmd ci
npm.cmd run dev
```

Se o erro `ENOENT` indicar que o `package.json` não foi encontrado, localize o arquivo e entre na pasta que o contém.

```powershell
Get-ChildItem -Path . -Filter package.json -Recurse
Set-Location "C:\caminho\mostrado\pelo\comando"
```

#### Verificações

```bash
npm run typecheck
npm run lint
npm run build
```

Para testar a versão de produção, gere o build e inicie o servidor.

```bash
npm run build
npm start
```

### Observações

O projeto está em desenvolvimento. As matrizes curriculares da UFPB podem mudar. Confira a oferta de turmas e os horários no SIGAA a cada semestre.

Fique à vontade para contribuir com novas funcionalidades.

- # EN-US

### UFPB Academic Planner

Developed by Giullie Andrade
Federal University of Paraíba

## Access the planner in your browser

[Open planner](https://planejador-academico-ufpb.gradelab.workers.dev/)

### Objective

The project's objective is to help visualize curriculum flowcharts and plan, more efficiently, the upcoming semester for the Data Science and Artificial Intelligence, Computer Science, and Computer Engineering programs.

The interface uses React and TypeScript.

### How the planner chooses courses

The planner starts with the courses you have already completed. To mark a course as complete, you must meet its prerequisites or their equivalents. When you select an entire semester, the planner checks prerequisites against the courses you previously marked as complete.

The planner models course selection as a constraint satisfaction problem (CSP). It checks prerequisites and equivalencies, excludes courses you want to avoid, and matches the number of required courses and electives you choose.

Branch and bound searches for the schedule that unlocks the most required courses if you pass all the suggested courses. Each newly available course counts once. The highest total priority score breaks ties. Scores reflect the course type, its recommended semester and its position in the prerequisite graph.

To find the maximum score for a partial schedule, the algorithm fills the remaining slots in each category in priority order. It skips combinations that are infeasible or cannot improve on the best schedule found so far.

### Requirements

- Use Node.js 22.13 or later in the 22.x series, or Node.js 24 or later. Versions 20.19 and 22.12 meet only some dependency requirements, including Vite's.
- npm, included with the Node.js installation.

Check the installed versions.

```bash
node --version
npm --version
```

## Running locally

Run these commands in the folder that contains `package.json`.

```bash
npm ci
npm run dev
```

In your browser, open the URL shown in the terminal.

If the Windows execution policy blocks `npm` in PowerShell, use `npm.cmd`.

```powershell
npm.cmd ci
npm.cmd run dev
```

If `ENOENT` says it cannot find `package.json`, locate the file and switch to its folder.

```powershell
Get-ChildItem -Path . -Filter package.json -Recurse
Set-Location "C:\caminho\mostrado\pelo\comando"
```

### Checks

```bash
npm run typecheck
npm run lint
npm run build
```

Run these commands to test the production server.

```bash
npm run build
npm start
```

### Notes

The project is under development. UFPB may update its curricula. Check course offerings and class times in SIGAA each semester.

Contributions are welcome.
