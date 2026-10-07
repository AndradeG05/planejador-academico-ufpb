![Interface do Planejador Acadêmico UFPB](docs/images/planejador-academico.jpg)

- # PT-BR

### Planejador Acadêmico UFPB

Desenvolvida por Giullie Andrade
Universidade Federal da Paraíba

## Acesse o planejador pelo navegador

[Abrir planejador](https://planejador-academico-ufpb.gradelab.workers.dev/)


### Objetivo

Objetivo do projeto é ajudar a visualizar fluxogramas curriculares e planejar, de maneira mais eficiente, o próximo período dos cursos de Ciência de Dados e Inteligência Artificial, Ciência da Computação e Engenharia da Computação.

O projeto tem sua prôpria interface com React, TypeScript e um solucionador próprio baseado em CSP, Branch and Bound e limites calculados por Simplex ,que vai buscar a combinação de disciplinas com maior soma de prioridades dentro da composição definida pelo aluno.

## Requisitos

- Node.js 20.19 ou superior, ou Node.js 22.12 ou superior;
- npm, incluído na instalação do Node.js.

Confira a instalação:

```bash
node --version
npm --version
```

### Como rodar localmente

Abra um terminal na pasta que contém o `package.json` e execute:

```bash
npm ci
npm run dev
```

Então acesse o endereço informado.

No PowerShell, caso a política do windows bloqueie `npm`, use `npm.cmd`:

```powershell
npm.cmd ci
npm.cmd run dev
```

Se aparecer `ENOENT` informando que `package.json` não foi encontrado, o terminal está na pasta errada. Localize o arquivo e entre na pasta correta:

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

Para testar o servidor gerado para produção:

```bash
npm run build
npm start
```

### Observações

O projeto está ainda em desenvolvimento, como as grades curriculares da UFPB passam por ajustes de tempos em tempos, faz sentido revisar a disponibilidade das matérias a cada semestre no site oficial da universidade. A proposta é mais focado em explorar algoritmos e otimização linear como ferramenta de apoio ao planejamento das grades.

Fiquem a vontade caso queiram implementar mais alguma funcionalidade.

- # EN-US

### UFPB Academic Planner

Developed by Giullie Andrade
Federal University of Paraíba

## Access the planner in your browser

[Open planner](https://planejador-academico-ufpb.gradelab.workers.dev/)

### Objective

The project's objective is to help visualize curriculum flowcharts and plan, more efficiently, the upcoming semester for the Data Science and Artificial Intelligence, Computer Science, and Computer Engineering programs.

The project has its own interface built with React and TypeScript, along with a custom solver based on CSP, Branch and Bound, and bounds computed via Simplex. The goal is to maximize the sum of priorities among schedules that respect exactly the composition requested by the student.

### Requirements

- Node.js 20.19 or higher, or Node.js 22.12 or higher;
- npm, included with the Node.js installation.

Check the installation:

```bash
node --version
npm --version
```

## Running locally

Open a terminal in the folder containing `package.json` and run:

```bash
npm ci
npm run dev
```

Then open the address shown in the output.

On PowerShell, if Windows execution policy blocks `npm`, use `npm.cmd`:

```powershell
npm.cmd ci
npm.cmd run dev
```

If you see an `ENOENT` error saying `package.json` was not found, the terminal is in the wrong folder. Locate the file and move to the correct folder:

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
To test the production server build:

```bash
npm run build
npm start
```

### Notes

The project is still under development. Since UFPB's curricula undergo periodic adjustments, it makes sense to review course availability each semester on the university's official website. The focus of this project is exploring algorithms and linear optimization as a support tool for curriculum planning.

Feel free to implement additional features!
