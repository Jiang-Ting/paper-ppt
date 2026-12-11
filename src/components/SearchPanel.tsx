import { useState } from 'react'

interface SearchPanelProps {
  onSearch: (query: string) => void
}

const HOT_DOMAINS = ['人工智能', '计算机科学', '生物医学', '化学材料', '物理', '经济管理']

export default function SearchPanel({ onSearch }: SearchPanelProps) {
  const [query, setQuery] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSearch(query)
  }

  const handleChip = (domain: string) => {
    setQuery(domain)
    onSearch(domain)
  }

  return (
    <section id="search" className="mx-auto max-w-[1280px] px-4 md:px-6">
      <div className="relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-blue-50 via-white to-indigo-50 px-6 py-10 md:px-10 md:py-14">
        {/* 装饰光斑 */}
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-blue-200/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-indigo-200/40 blur-3xl" />

        <div className="relative">
          <div className="mb-6 text-center">
            <span className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white/70 px-3 py-1 text-xs font-medium text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
              硕博论文 PPT 检索社区
            </span>
            <h1 className="text-2xl font-bold text-ink md:text-4xl">
              找到你要的那篇论文的{' '}
              <span className="text-gradient">学习 PPT</span>
            </h1>
            <p className="mx-auto mt-3 max-w-xl text-sm text-muted md:text-base">
              搜索论文，查看社区同学分享的组会汇报与学习 PPT，让读论文更高效
            </p>
          </div>

          {/* 搜索框 */}
          <form onSubmit={handleSubmit} className="mx-auto flex max-w-2xl items-center gap-2 rounded-xl border border-line bg-white p-1.5 shadow-lg shadow-blue-500/5 transition focus-within:border-primary focus-within:shadow-blue-500/10">
            <svg
              className="ml-3 shrink-0 text-muted"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="输入论文标题、作者、DOI 或关键词"
              className="flex-1 bg-transparent py-2.5 text-sm text-ink outline-none placeholder:text-gray-400 md:text-base"
            />
            <button
              type="submit"
              className="btn-primary flex shrink-0 items-center gap-1.5 px-5 py-2.5 text-sm md:px-6"
            >
              搜索
            </button>
          </form>

          {/* 热门领域 */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs text-muted">热门领域：</span>
            {HOT_DOMAINS.map((d) => (
              <button
                key={d}
                onClick={() => handleChip(d)}
                className="rounded-full border border-line bg-white px-3 py-1 text-xs text-ink-soft transition hover:border-primary hover:text-primary"
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
