import { useEffect, useMemo, useState } from 'react'
import './App.css'

type Severity = 'high' | 'medium' | 'low' | 'info'

type Finding = {
  id: string
  severity: Severity
  title: string
  detail: string
  evidence: string
  action: string
  category: string
}

type Analysis = {
  summary: {
    repoName: string
    root: string
    profile: string
    scannedAt: string
    durationMs: number
    files: number
    sourceFiles: number
    testFiles: number
    totalLines: number
    configFiles: number
    qualityScore: number
    grade: string
  }
  languages: Array<{ name: string; count: number; percent: number }>
  architecture: Array<{ name: string; files: number; lines: number }>
  hotspots: Array<{ path: string; language: string; lines: number; complexity: number; sizeBytes: number; skipped: boolean }>
  findings: Finding[]
  recommendations: string[]
  reportMarkdown: string
}

type Health = {
  ok: boolean
  cwd: string
  demoPath: string
  node: string
  platform: string
  maxFiles: number
}

const profiles = [
  { id: 'portfolio', name: '简历展示', detail: '强调项目亮点、工程闭环和可讲述性。' },
  { id: 'review', name: '代码审查', detail: '优先暴露风险、测试缺口和可维护性问题。' },
  { id: 'security', name: '安全扫描', detail: '更关注疑似密钥、危险配置和暴露面。' },
]

const recentRepos = [
  'E:\\codex\\software engineer\\webpilot-agent',
  'E:\\codex\\software engineer\\repolens-agent',
  'demo',
]

function App() {
  const [repoPath, setRepoPath] = useState('E:\\codex\\software engineer\\webpilot-agent')
  const [profile, setProfile] = useState('portfolio')
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [isScanning, setIsScanning] = useState(false)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [selectedFindingId, setSelectedFindingId] = useState('')
  const [activeTab, setActiveTab] = useState<'findings' | 'architecture' | 'hotspots'>('findings')

  const selectedFinding = useMemo(
    () => analysis?.findings.find((finding) => finding.id === selectedFindingId) ?? analysis?.findings[0],
    [analysis, selectedFindingId],
  )

  const severityCounts = useMemo(() => {
    const counts: Record<Severity, number> = { high: 0, medium: 0, low: 0, info: 0 }
    for (const finding of analysis?.findings ?? []) counts[finding.severity] += 1
    return counts
  }, [analysis])

  useEffect(() => {
    async function bootstrap() {
      try {
        const healthResponse = await fetch('/api/health', { cache: 'no-store' })
        if (healthResponse.ok) setHealth((await healthResponse.json()) as Health)
      } catch {
        // Initial diagnostics should not block the demo analysis.
      }
      setIsScanning(true)
      try {
        const response = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: 'demo', profile: 'portfolio' }),
        })
        if (!response.ok) return
        const data = (await response.json()) as Analysis
        setAnalysis(data)
        setSelectedFindingId(data.findings[0]?.id ?? '')
      } finally {
        setIsScanning(false)
      }
    }

    void bootstrap()
  }, [])

  async function loadHealth() {
    try {
      const response = await fetch('/api/health', { cache: 'no-store' })
      if (!response.ok) return
      setHealth((await response.json()) as Health)
    } catch {
      // Health is useful, but the demo path should still work without it.
    }
  }

  async function runAnalysis(pathOverride?: string) {
    const targetPath = pathOverride ?? repoPath.trim()
    if (!targetPath) {
      showToast('请先输入仓库路径。')
      return
    }

    setIsScanning(true)
    setError('')
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetPath, profile }),
      })
      const data = (await response.json()) as Analysis | { error?: string }
      if (!response.ok) throw new Error('error' in data ? data.error : '分析失败。')
      setAnalysis(data as Analysis)
      setSelectedFindingId((data as Analysis).findings[0]?.id ?? '')
      showToast(targetPath === 'demo' ? '已载入演示仓库分析。' : '仓库分析已完成。')
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : '分析失败，请检查路径。')
    } finally {
      setIsScanning(false)
    }
  }

  function exportMarkdown() {
    if (!analysis) return showToast('还没有报告可导出。')
    downloadFile(`repolens-${analysis.summary.repoName}.md`, analysis.reportMarkdown, 'text/markdown;charset=utf-8')
    showToast('Markdown 报告已导出。')
  }

  function exportJson() {
    if (!analysis) return showToast('还没有分析结果可导出。')
    downloadFile(`repolens-${analysis.summary.repoName}.json`, JSON.stringify(analysis, null, 2), 'application/json;charset=utf-8')
    showToast('JSON 分析包已导出。')
  }

  async function copyTalkingPoints() {
    const points = buildTalkingPoints(analysis)
    try {
      await navigator.clipboard.writeText(points)
      showToast('面试讲法已复制。')
    } catch {
      showToast('浏览器不允许复制，可以导出报告。')
    }
  }

  function showToast(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(''), 2300)
  }

  return (
    <main className="app-shell">
      {toast && <div className="toast">{toast}</div>}

      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">R</span>
          <strong>RepoLens Agent</strong>
          <span>本地代码仓库审查 Agent</span>
        </div>
        <div className="top-actions">
          <span className="status-dot" />
          <span>{health ? `本机在线 · ${health.platform}` : '本机检测中'}</span>
          <button onClick={() => void loadHealth()}>重新检测</button>
        </div>
      </header>

      <aside className="sidebar">
        <section className="side-card primary">
          <strong>仓库入口</strong>
          <p>输入本机路径，RepoLens 会只读扫描文件结构并生成工程健康报告。</p>
          <button onClick={() => void runAnalysis('demo')}>载入演示仓库</button>
        </section>

        <section className="side-section">
          <div className="side-heading">
            <span>最近仓库</span>
            <small>{recentRepos.length}</small>
          </div>
          <div className="repo-list">
            {recentRepos.map((repo) => (
              <button key={repo} onClick={() => setRepoPath(repo)}>
                <span>{repo === 'demo' ? '演示' : repo.split('\\').at(-1)}</span>
                <small>{repo}</small>
              </button>
            ))}
          </div>
        </section>

        <section className="side-section">
          <div className="side-heading">
            <span>分析档位</span>
            <small>{profileLabel(profile)}</small>
          </div>
          <div className="profile-list">
            {profiles.map((item) => (
              <button key={item.id} className={profile === item.id ? 'active' : ''} onClick={() => setProfile(item.id)}>
                <strong>{item.name}</strong>
                <span>{item.detail}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="side-card">
          <strong>本地安全边界</strong>
          <p>只读扫描，不上传源码，不连接远端服务。所有报告都在本机生成。</p>
        </section>
      </aside>

      <section className="workspace">
        <section className="command panel">
          <div>
            <span>创建仓库审查任务</span>
            <strong>{analysis ? `${analysis.summary.repoName} · ${analysis.summary.grade}` : '等待扫描'}</strong>
          </div>
          <label>
            <span>仓库路径</span>
            <input value={repoPath} onChange={(event) => setRepoPath(event.target.value)} placeholder="E:\codex\software engineer\webpilot-agent" />
          </label>
          <button className="primary-button" onClick={() => void runAnalysis()} disabled={isScanning}>
            {isScanning ? '扫描中...' : '开始分析'}
          </button>
        </section>

        {error && <div className="error-banner">{error}</div>}

        <section className="score-row">
          <MetricCard label="质量评分" value={analysis ? `${analysis.summary.qualityScore}` : '--'} suffix={analysis?.summary.grade ?? ''} />
          <MetricCard label="源码文件" value={`${analysis?.summary.sourceFiles ?? '--'}`} suffix={`${analysis?.summary.files ?? 0} files`} />
          <MetricCard label="测试信号" value={`${analysis?.summary.testFiles ?? '--'}`} suffix="test files" />
          <MetricCard label="风险发现" value={`${analysis?.findings.length ?? '--'}`} suffix={`${severityCounts.high} high`} />
        </section>

        <section className="stages panel">
          <Stage done label="读取结构" detail="跳过 node_modules / dist / .git" />
          <Stage done={Boolean(analysis)} label="分析信号" detail="语言、行数、测试、配置" />
          <Stage done={Boolean(analysis)} label="风险归因" detail="安全、架构、测试、文档" />
          <Stage done={Boolean(analysis?.reportMarkdown)} label="生成报告" detail="Markdown / JSON 可导出" />
        </section>

        <section className="main-panel panel">
          <div className="tabs">
            <button className={activeTab === 'findings' ? 'active' : ''} onClick={() => setActiveTab('findings')}>风险发现</button>
            <button className={activeTab === 'architecture' ? 'active' : ''} onClick={() => setActiveTab('architecture')}>架构地图</button>
            <button className={activeTab === 'hotspots' ? 'active' : ''} onClick={() => setActiveTab('hotspots')}>复杂度热点</button>
            <span>{analysis ? `耗时 ${analysis.summary.durationMs}ms` : '等待任务'}</span>
          </div>

          {activeTab === 'findings' && (
            <div className="findings-grid">
              <div className="finding-table">
                {(analysis?.findings ?? []).map((finding) => (
                  <button
                    key={finding.id}
                    className={selectedFinding?.id === finding.id ? 'selected' : ''}
                    onClick={() => setSelectedFindingId(finding.id)}
                  >
                    <SeverityBadge severity={finding.severity} />
                    <strong>{finding.title}</strong>
                    <span>{finding.category}</span>
                  </button>
                ))}
              </div>
              <FindingDetail finding={selectedFinding} />
            </div>
          )}

          {activeTab === 'architecture' && <ArchitectureMap analysis={analysis} />}
          {activeTab === 'hotspots' && <HotspotTable analysis={analysis} />}
        </section>
      </section>

      <aside className="report-column">
        <section className="panel report-preview">
          <PanelTitle title="交付报告" meta="Markdown" />
          {analysis ? (
            <article>
              <h2>RepoLens 工程健康报告</h2>
              <p>{analysis.summary.repoName} 当前评分为 {analysis.summary.qualityScore}/100，主要风险集中在 {topCategories(analysis.findings)}。</p>
              <ul>
                {analysis.recommendations.slice(0, 4).map((item) => <li key={item}>{item}</li>)}
              </ul>
            </article>
          ) : (
            <EmptyState title="报告等待生成" detail="运行分析后会输出可复制、可导出的工程健康报告。" />
          )}
          <div className="report-actions">
            <button onClick={exportMarkdown} disabled={!analysis}>导出 MD</button>
            <button onClick={exportJson} disabled={!analysis}>导出 JSON</button>
          </div>
        </section>

        <section className="panel distribution">
          <PanelTitle title="语言分布" meta={`${analysis?.languages.length ?? 0} 类`} />
          <div className="language-list">
            {(analysis?.languages ?? []).slice(0, 6).map((language) => (
              <div key={language.name}>
                <span>{language.name}</span>
                <strong>{language.percent}%</strong>
                <i style={{ width: `${language.percent}%` }} />
              </div>
            ))}
          </div>
        </section>

        <section className="panel interview">
          <PanelTitle title="简历讲法" meta="面试可用" />
          <ol>
            {buildTalkingPoints(analysis).split('\n').slice(0, 4).map((line) => (
              <li key={line}>{line.replace(/^\d+\.\s*/, '')}</li>
            ))}
          </ol>
          <button onClick={() => void copyTalkingPoints()}>复制讲法</button>
        </section>
      </aside>
    </main>
  )
}

function MetricCard({ label, value, suffix }: { label: string; value: string; suffix: string }) {
  return (
    <div className="metric-card panel">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{suffix}</small>
    </div>
  )
}

function Stage({ done, label, detail }: { done: boolean; label: string; detail: string }) {
  return (
    <div className={done ? 'done' : ''}>
      <span>{done ? '✓' : '·'}</span>
      <strong>{label}</strong>
      <small>{detail}</small>
    </div>
  )
}

function PanelTitle({ title, meta }: { title: string; meta: string }) {
  return (
    <div className="panel-title">
      <strong>{title}</strong>
      <span>{meta}</span>
    </div>
  )
}

function SeverityBadge({ severity }: { severity: Severity }) {
  const text = { high: '高', medium: '中', low: '低', info: '信息' }[severity]
  return <em className={`severity ${severity}`}>{text}</em>
}

function FindingDetail({ finding }: { finding?: Finding }) {
  if (!finding) return <EmptyState title="暂无发现" detail="扫描完成后会列出风险、证据和建议动作。" />
  return (
    <section className="finding-detail">
      <div>
        <SeverityBadge severity={finding.severity} />
        <span>{finding.category}</span>
      </div>
      <h3>{finding.title}</h3>
      <p>{finding.detail}</p>
      <label>证据</label>
      <code>{finding.evidence}</code>
      <label>建议动作</label>
      <p>{finding.action}</p>
    </section>
  )
}

function ArchitectureMap({ analysis }: { analysis: Analysis | null }) {
  if (!analysis) return <EmptyState title="暂无架构图" detail="运行分析后会显示目录规模和代码行数。" />
  const maxLines = Math.max(...analysis.architecture.map((item) => item.lines), 1)
  return (
    <div className="architecture-map">
      {analysis.architecture.map((item) => (
        <div key={item.name}>
          <strong>{item.name}</strong>
          <span>{item.files} files · {item.lines} lines</span>
          <i style={{ width: `${Math.max(10, Math.round((item.lines / maxLines) * 100))}%` }} />
        </div>
      ))}
    </div>
  )
}

function HotspotTable({ analysis }: { analysis: Analysis | null }) {
  if (!analysis) return <EmptyState title="暂无热点" detail="运行分析后会显示大型文件和复杂度信号。" />
  return (
    <div className="hotspot-table">
      <table>
        <thead>
          <tr>
            <th>文件</th>
            <th>语言</th>
            <th>行数</th>
            <th>复杂度信号</th>
          </tr>
        </thead>
        <tbody>
          {analysis.hotspots.map((item) => (
            <tr key={item.path}>
              <td>{item.path}</td>
              <td>{item.language}</td>
              <td>{item.lines}</td>
              <td>{item.complexity}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
  )
}

function profileLabel(profile: string) {
  return profiles.find((item) => item.id === profile)?.name ?? '默认'
}

function topCategories(findings: Finding[]) {
  const categories = [...new Set(findings.slice(0, 3).map((finding) => finding.category))]
  return categories.length > 0 ? categories.join('、') : '基础健康'
}

function buildTalkingPoints(analysis: Analysis | null) {
  return [
    '1. 背景：我做了一个本地代码仓库审查 Agent，用来把仓库健康情况从主观判断变成可复核报告。',
    `2. 核心能力：它会扫描目录结构、语言分布、测试信号、复杂度热点、安全线索和工程化配置。`,
    `3. 技术实现：前端用 React/Vite 做产品化工作台，后端用 Node 只读扫描本机仓库并生成 Markdown/JSON 报告。`,
    analysis
      ? `4. 演示结果：本次分析 ${analysis.summary.repoName}，扫描 ${analysis.summary.files} 个文件，发现 ${analysis.findings.length} 条风险，质量评分 ${analysis.summary.qualityScore}/100。`
      : '4. 演示结果：运行后可以展示风险表、架构地图、复杂度热点和导出报告。',
    '5. 安全边界：不上传源码、不写入目标仓库，只在本机生成分析结果。'
  ].join('\n')
}

function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export default App
