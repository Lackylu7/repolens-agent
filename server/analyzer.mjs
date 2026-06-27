import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const ignoredDirectories = new Set([
  ".git",
  ".next",
  ".turbo",
  ".venv",
  "coverage",
  "data",
  "dist",
  "build",
  "node_modules",
  "playwright-report",
  "target",
  "vendor"
]);

const textExtensions = new Set([
  ".c",
  ".cpp",
  ".cs",
  ".css",
  ".go",
  ".html",
  ".java",
  ".js",
  ".jsx",
  ".json",
  ".md",
  ".mjs",
  ".py",
  ".rs",
  ".scss",
  ".ts",
  ".tsx",
  ".vue",
  ".yaml",
  ".yml"
]);

const languageByExtension = new Map([
  [".ts", "TypeScript"],
  [".tsx", "TypeScript"],
  [".js", "JavaScript"],
  [".jsx", "JavaScript"],
  [".mjs", "JavaScript"],
  [".py", "Python"],
  [".css", "CSS"],
  [".scss", "CSS"],
  [".html", "HTML"],
  [".json", "JSON"],
  [".md", "Markdown"],
  [".yml", "YAML"],
  [".yaml", "YAML"],
  [".go", "Go"],
  [".rs", "Rust"],
  [".java", "Java"],
  [".cs", "C#"]
]);

const testPattern = /(^|[./\\])(__tests__|tests?|spec|e2e)([./\\]|$)|\.(test|spec|e2e)\.[cm]?[jt]sx?$/i;
const sourcePattern = /\.(tsx?|jsx?|py|go|rs|java|cs|vue)$/i;
const secretPattern = /(sk-[A-Za-z0-9_-]{20,}|api[_-]?key\s*[:=]\s*["']?[A-Za-z0-9_-]{16,}|password\s*[:=]\s*["']?[^"'\s]{8,}|token\s*[:=]\s*["']?[A-Za-z0-9_-]{20,})/i;
const todoPattern = /\b(TODO|FIXME|HACK|XXX)\b/g;
const complexityPattern = /\b(if|for|while|switch|case|catch|&&|\|\||\?)\b/g;

export async function analyzeRepository(inputPath, options = {}) {
  const startedAt = Date.now();
  const root = path.resolve(inputPath || ".");
  const profile = options.profile ?? "portfolio";
  const rootStat = await stat(root).catch(() => null);

  if (!rootStat?.isDirectory()) {
    const error = new Error("目标路径不是可读取的文件夹。");
    error.statusCode = 400;
    throw error;
  }

  const files = await collectFiles(root, Number(options.maxFiles ?? 5000));
  const analyzedFiles = [];
  const languageMap = new Map();
  const directories = new Map();
  const todos = [];
  const secrets = [];
  const largeFiles = [];
  let sourceFiles = 0;
  let testFiles = 0;
  let totalLines = 0;
  let configFiles = 0;

  for (const file of files) {
    const ext = path.extname(file.absolute).toLowerCase();
    const relative = file.relative.replaceAll("\\", "/");
    const topDirectory = relative.includes("/") ? relative.split("/")[0] : ".";
    const directory = directories.get(topDirectory) ?? { name: topDirectory, files: 0, lines: 0 };
    directory.files += 1;
    directories.set(topDirectory, directory);

    if (isConfigFile(relative)) configFiles += 1;
    if (sourcePattern.test(relative)) sourceFiles += 1;
    if (testPattern.test(relative)) testFiles += 1;

    const language = languageByExtension.get(ext) ?? "Other";
    languageMap.set(language, (languageMap.get(language) ?? 0) + 1);

    if (!textExtensions.has(ext) || file.size > 650_000) {
      analyzedFiles.push({
        path: relative,
        language,
        lines: 0,
        complexity: 0,
        sizeBytes: file.size,
        skipped: true
      });
      continue;
    }

    const text = await readFile(file.absolute, "utf8").catch(() => "");
    const lines = text ? text.split(/\r?\n/).length : 0;
    const complexity = (text.match(complexityPattern) ?? []).length;
    const todoMatches = [...text.matchAll(todoPattern)];
    const secretMatch = text.match(secretPattern);

    totalLines += lines;
    directory.lines += lines;

    if (todoMatches.length > 0) {
      todos.push({
        path: relative,
        count: todoMatches.length,
        sample: firstMatchingLine(text, todoPattern)
      });
    }

    if (secretMatch) {
      secrets.push({
        path: relative,
        sample: redactSecret(secretMatch[0])
      });
    }

    if (lines >= 420) {
      largeFiles.push({ path: relative, lines });
    }

    analyzedFiles.push({
      path: relative,
      language,
      lines,
      complexity,
      sizeBytes: file.size,
      skipped: false
    });
  }

  const findings = buildFindings({
    root,
    profile,
    files,
    sourceFiles,
    testFiles,
    totalLines,
    configFiles,
    todos,
    secrets,
    largeFiles,
    analyzedFiles
  });

  const qualityScore = scoreRepository(findings, sourceFiles, testFiles, totalLines);
  const hotspots = analyzedFiles
    .filter((file) => !file.skipped)
    .sort((a, b) => b.lines + b.complexity * 4 - (a.lines + a.complexity * 4))
    .slice(0, 8);

  const languages = [...languageMap.entries()]
    .map(([name, count]) => ({ name, count, percent: Math.round((count / Math.max(files.length, 1)) * 100) }))
    .sort((a, b) => b.count - a.count);

  const architecture = [...directories.values()]
    .sort((a, b) => b.lines - a.lines || b.files - a.files)
    .slice(0, 12);

  const summary = {
    repoName: path.basename(root),
    root,
    profile,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    files: files.length,
    sourceFiles,
    testFiles,
    totalLines,
    configFiles,
    qualityScore,
    grade: gradeFromScore(qualityScore)
  };

  const reportMarkdown = buildMarkdownReport({ summary, languages, architecture, hotspots, findings });

  return {
    summary,
    languages,
    architecture,
    hotspots,
    findings,
    reportMarkdown,
    recommendations: buildRecommendations(findings, profile)
  };
}

export function createDemoAnalysis() {
  return {
    summary: {
      repoName: "sample-saas-api",
      root: "演示仓库",
      profile: "portfolio",
      scannedAt: new Date().toISOString(),
      durationMs: 380,
      files: 184,
      sourceFiles: 97,
      testFiles: 18,
      totalLines: 14620,
      configFiles: 11,
      qualityScore: 84,
      grade: "A-"
    },
    languages: [
      { name: "TypeScript", count: 96, percent: 52 },
      { name: "JavaScript", count: 28, percent: 15 },
      { name: "Markdown", count: 18, percent: 10 },
      { name: "JSON", count: 16, percent: 9 },
      { name: "CSS", count: 12, percent: 7 }
    ],
    architecture: [
      { name: "src", files: 88, lines: 9900 },
      { name: "tests", files: 18, lines: 2100 },
      { name: "docs", files: 12, lines: 840 },
      { name: "server", files: 9, lines: 760 }
    ],
    hotspots: [
      { path: "src/services/billing.ts", language: "TypeScript", lines: 612, complexity: 91, sizeBytes: 18440, skipped: false },
      { path: "src/routes/admin.ts", language: "TypeScript", lines: 488, complexity: 74, sizeBytes: 14320, skipped: false }
    ],
    findings: [
      {
        id: "tests-coverage-signal",
        severity: "medium",
        title: "测试覆盖信号偏低",
        detail: "测试文件与源码文件比例约 18.6%，建议补足核心业务路径。",
        evidence: "18 tests / 97 source files",
        action: "先覆盖 billing、auth、admin routes 的用户可见行为。",
        category: "测试"
      },
      {
        id: "hotspot-large-files",
        severity: "medium",
        title: "存在大型热点文件",
        detail: "2 个文件超过 420 行，可能聚合了过多职责。",
        evidence: "src/services/billing.ts",
        action: "按领域拆分，并把回归测试先补上。",
        category: "架构"
      }
    ],
    recommendations: [
      "优先补齐高风险业务路径的测试。",
      "拆分大型热点文件前先建立行为测试。",
      "把扫描报告作为 PR 审查前置检查。"
    ],
    reportMarkdown: "# RepoLens 工程健康报告\n\n这是演示分析报告。"
  };
}

async function collectFiles(root, maxFiles) {
  const queue = [root];
  const files = [];

  while (queue.length > 0 && files.length < maxFiles) {
    const current = queue.shift();
    const entries = await readdir(current, { withFileTypes: true }).catch(() => []);

    for (const entry of entries) {
      if (entry.name.startsWith(".") && entry.name !== ".github" && entry.name !== ".env.example") {
        if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
      }

      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!ignoredDirectories.has(entry.name)) queue.push(absolute);
        continue;
      }

      if (!entry.isFile()) continue;
      const fileStat = await stat(absolute).catch(() => null);
      if (!fileStat) continue;
      files.push({
        absolute,
        relative: path.relative(root, absolute),
        size: fileStat.size
      });
      if (files.length >= maxFiles) break;
    }
  }

  return files;
}

function buildFindings(context) {
  const findings = [];
  const testRatio = context.sourceFiles > 0 ? context.testFiles / context.sourceFiles : 0;
  const todoCount = context.todos.reduce((sum, item) => sum + item.count, 0);
  const hotspotCount = context.largeFiles.length;
  const anyCount = context.analyzedFiles.filter((file) => /\bany\b/i.test(file.path)).length;

  if (context.testFiles === 0) {
    findings.push(finding("tests-missing", "high", "测试缺失", "没有识别到测试文件，回归风险较高。", "0 test files", "先为核心用户路径补 3-5 个端到端或集成测试。", "测试"));
  } else if (testRatio < 0.18) {
    findings.push(finding("tests-low-signal", "medium", "测试覆盖信号偏低", `测试文件与源码文件比例约 ${Math.round(testRatio * 100)}%，需要补足关键路径。`, `${context.testFiles} tests / ${context.sourceFiles} source files`, "优先覆盖认证、支付、数据写入和导出流程。", "测试"));
  }

  if (context.secrets.length > 0) {
    findings.push(finding("secret-like-values", "high", "疑似敏感信息", "发现疑似 token、password 或 API key 字符串。", context.secrets.slice(0, 3).map((item) => `${item.path}: ${item.sample}`).join("；"), "确认是否为真实密钥；如属实，立即轮换并从历史中清理。", "安全"));
  }

  if (!existsSync(path.join(context.root, "README.md"))) {
    findings.push(finding("readme-missing", "medium", "缺少 README", "仓库根目录没有 README.md，会影响协作和简历展示。", "README.md not found", "补充目标、运行命令、架构说明和验证方式。", "文档"));
  }

  if (!existsSync(path.join(context.root, ".github", "workflows"))) {
    findings.push(finding("ci-missing", "medium", "缺少 CI 工作流", "没有发现 GitHub Actions 工作流，代码质量依赖本地人工执行。", ".github/workflows not found", "增加 typecheck、test、build 的基础流水线。", "工程化"));
  }

  if (todoCount >= 5) {
    findings.push(finding("todo-cluster", "low", "技术债标记较多", `发现 ${todoCount} 个 TODO/FIXME/HACK 标记。`, context.todos.slice(0, 3).map((item) => `${item.path} (${item.count})`).join("；"), "把 TODO 分成 bug、债务、想法三类，保留有 owner 的项。", "维护性"));
  }

  if (hotspotCount > 0) {
    findings.push(finding("large-hotspots", hotspotCount >= 4 ? "high" : "medium", "大型热点文件", `${hotspotCount} 个文件超过 420 行，可能承担过多职责。`, context.largeFiles.slice(0, 4).map((item) => `${item.path} (${item.lines})`).join("；"), "先补行为测试，再按领域拆分。", "架构"));
  }

  const packageJson = path.join(context.root, "package.json");
  if (existsSync(packageJson) && !existsSync(path.join(context.root, "package-lock.json")) && !existsSync(path.join(context.root, "pnpm-lock.yaml")) && !existsSync(path.join(context.root, "yarn.lock"))) {
    findings.push(finding("lockfile-missing", "medium", "缺少锁文件", "存在 package.json 但没有识别到包管理器锁文件。", "package.json without lock file", "提交锁文件，确保本地和 CI 安装结果一致。", "依赖"));
  }

  if (context.configFiles === 0) {
    findings.push(finding("config-thin", "low", "工程配置较薄", "没有识别到明显的 lint、test、tsconfig 或构建配置。", "0 config files", "补充最小质量门禁：lint、typecheck、test。", "工程化"));
  }

  if (anyCount > 0) {
    findings.push(finding("type-any-paths", "low", "类型风险线索", "部分文件名或路径显示可能存在类型绕过习惯。", `${anyCount} matching paths`, "审查核心模块中的 any、unknown、类型断言使用。", "类型"));
  }

  return findings.length > 0
    ? findings
    : [finding("healthy-baseline", "info", "基础健康良好", "没有发现明显高风险信号。", `${context.files.length} files scanned`, "继续保持测试、CI、README 和依赖更新。", "总结")];
}

function finding(id, severity, title, detail, evidence, action, category) {
  return { id, severity, title, detail, evidence, action, category };
}

function scoreRepository(findings, sourceFiles, testFiles, totalLines) {
  const penalty = findings.reduce((sum, item) => {
    if (item.severity === "high") return sum + 18;
    if (item.severity === "medium") return sum + 10;
    if (item.severity === "low") return sum + 4;
    return sum;
  }, 0);
  const testBonus = sourceFiles > 0 ? Math.min(8, Math.round((testFiles / sourceFiles) * 30)) : 0;
  const scalePenalty = totalLines > 50_000 ? 5 : 0;
  return Math.max(35, Math.min(98, 90 + testBonus - penalty - scalePenalty));
}

function gradeFromScore(score) {
  if (score >= 92) return "A";
  if (score >= 84) return "A-";
  if (score >= 76) return "B+";
  if (score >= 68) return "B";
  if (score >= 58) return "C";
  return "D";
}

function buildRecommendations(findings, profile) {
  const recommendations = findings.slice(0, 5).map((item) => item.action);
  if (profile === "portfolio") {
    recommendations.push("把报告中的架构摘要、测试策略和风险修复路径整理成简历项目亮点。");
  }
  return [...new Set(recommendations)].slice(0, 6);
}

function buildMarkdownReport({ summary, languages, architecture, hotspots, findings }) {
  return [
    `# RepoLens 工程健康报告：${summary.repoName}`,
    "",
    `扫描路径：\`${summary.root}\``,
    "",
    `质量评分：**${summary.qualityScore}/100 (${summary.grade})**`,
    "",
    "## 摘要",
    "",
    `- 文件数：${summary.files}`,
    `- 源码文件：${summary.sourceFiles}`,
    `- 测试文件：${summary.testFiles}`,
    `- 总行数：${summary.totalLines}`,
    "",
    "## 语言分布",
    "",
    ...languages.map((item) => `- ${item.name}: ${item.count} files (${item.percent}%)`),
    "",
    "## 架构热区",
    "",
    ...architecture.map((item) => `- ${item.name}: ${item.files} files, ${item.lines} lines`),
    "",
    "## 复杂度热点",
    "",
    ...hotspots.map((item) => `- ${item.path}: ${item.lines} lines, complexity signal ${item.complexity}`),
    "",
    "## 风险发现",
    "",
    ...findings.map((item) => `### [${item.severity.toUpperCase()}] ${item.title}\n\n${item.detail}\n\n证据：${item.evidence}\n\n建议：${item.action}\n`),
    "",
    "## 面试讲法",
    "",
    "RepoLens 展示的是一个本地代码仓库审查 Agent：它扫描真实仓库，提取架构、测试、复杂度、安全和工程化信号，并生成可导出的工程健康报告。"
  ].join("\n");
}

function isConfigFile(relative) {
  return /(^|\/)(package\.json|tsconfig|vite\.config|next\.config|eslint|oxlint|vitest|jest|playwright|\.github|docker|compose|Makefile)/i.test(relative);
}

function firstMatchingLine(text, pattern) {
  const lines = text.split(/\r?\n/);
  return lines.find((line) => pattern.test(line))?.trim().slice(0, 160) ?? "";
}

function redactSecret(value) {
  if (value.length <= 12) return "<redacted>";
  return `${value.slice(0, 5)}...${value.slice(-4)}`;
}
