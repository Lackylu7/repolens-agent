import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeRepository, createDemoAnalysis } from "./analyzer.mjs";

describe("analyzeRepository", () => {
  it("detects test gaps, large files, and report output", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "repolens-"));
    try {
      await mkdir(path.join(root, "src"), { recursive: true });
      await writeFile(path.join(root, "README.md"), "# Demo\n", "utf8");
      await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: { build: "vite build" } }), "utf8");
      await writeFile(path.join(root, "src", "app.ts"), makeLargeSource(), "utf8");

      const analysis = await analyzeRepository(root);

      expect(analysis.summary.files).toBeGreaterThanOrEqual(3);
      expect(analysis.summary.sourceFiles).toBe(1);
      expect(analysis.findings.some((finding) => finding.id === "tests-missing")).toBe(true);
      expect(analysis.findings.some((finding) => finding.id === "large-hotspots")).toBe(true);
      expect(analysis.reportMarkdown).toContain("RepoLens 工程健康报告");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("createDemoAnalysis", () => {
  it("returns a portfolio-friendly demo payload", () => {
    const analysis = createDemoAnalysis();

    expect(analysis.summary.qualityScore).toBeGreaterThan(70);
    expect(analysis.findings.length).toBeGreaterThan(0);
    expect(analysis.reportMarkdown).toContain("演示分析报告");
  });
});

function makeLargeSource() {
  return Array.from({ length: 430 }, (_, index) => `export function f${index}() { if (${index} > 0) return ${index}; }`).join("\n");
}
