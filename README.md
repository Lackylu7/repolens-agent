# RepoLens Agent

RepoLens Agent is a local-first repository health and code review agent. It scans a local codebase, extracts architecture and quality signals, identifies risks, and generates an exportable engineering health report.

The UI is Chinese-first for portfolio demos and interview walkthroughs.

## What It Does

- scans a local repository path in read-only mode
- skips noisy directories such as `node_modules`, `.git`, `dist`, `build`, and `.next`
- summarizes language distribution, source files, test files, line counts, and configuration signals
- highlights risk findings across testing, security, architecture, maintainability, documentation, and CI
- detects complexity hotspots and large files
- generates Markdown and JSON reports
- includes interview talking points for resume demos

## Why This Project Exists

Most portfolio agents are chat wrappers. RepoLens shows engineering judgment:

- local filesystem scanning
- static analysis heuristics
- risk ranking
- evidence-backed findings
- report generation
- productized dashboard UI
- tests and build verification

It pairs well with WebPilot Agent: WebPilot handles browser workflows; RepoLens handles codebase quality analysis.

## Tech Stack

- React + Vite + TypeScript
- Node.js local HTTP server
- filesystem-based repository analysis
- Oxlint for linting
- Vitest for analyzer tests

## Quick Start

Install dependencies:

```bash
npm install
```

Run a production-like local version:

```bash
npm run build
npm run start
```

Open:

```text
http://127.0.0.1:3207
```

## Product Screenshots

Desktop:

```text
docs/screenshots/repolens-dashboard-cn.png
```

Mobile:

```text
docs/screenshots/repolens-mobile-cn.png
```

For frontend-only development:

```bash
npm run dev
```

The API server is provided by:

```bash
npm run start
```

## Commands

```bash
npm run lint    # lint React and TypeScript code
npm run test    # run analyzer tests
npm run build   # production build
npm run start   # local app + API server on port 3207
```

## Local Safety Model

RepoLens is read-only:

- it does not modify target repositories
- it does not upload source code
- it does not call external AI APIs
- it only returns local analysis results to the local UI

## Portfolio Talking Points

- Built a local code repository review agent instead of a chat-only demo.
- Implemented static analysis heuristics for tests, CI, docs, architecture hotspots, TODO debt, and secret-like strings.
- Designed a product dashboard that connects findings to evidence and remediation actions.
- Added Markdown / JSON exports so the result can be shared or attached to engineering reviews.
- Verified the scanner with focused tests and production build checks.

## Design Concept

The dashboard concept is saved at:

```text
public/concepts/repolens-dashboard-concept.png
```
