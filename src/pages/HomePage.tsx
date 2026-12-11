import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Paper, PptUpload } from '../types'
import SearchPanel from '../components/SearchPanel'
import PptViewer from '../components/PptViewer'
import { searchPapers, getUploads, tryDownload, resolveFigureUrl } from '../lib/db'
import { cloud } from '../lib/cloud'

// 领域 → 标签配色
const DOMAIN_COLORS: Record<string, string> = {
  人工智能: 'bg-blue-50 text-blue-600',
  计算机科学: 'bg-indigo-50 text-indigo-600',
  生物医学: 'bg-emerald-50 text-emerald-600',
  化学材料: 'bg-purple-50 text-purple-600',
  物理: 'bg-cyan-50 text-cyan-600',
  数学: 'bg-teal-50 text-teal-600',
  经济管理: 'bg-amber-50 text-amber-600',
  社会科学: 'bg-pink-50 text-pink-600',
}

export default function HomePage() {
  const [papers, setPapers] = useState<Paper[]>([])
  const [uploads, setUploads] = useState<PptUpload[]>([])
  const [query, setQuery] = useState('')
  const [viewing, setViewing] = useState<PptUpload | null>(null)
  const [loading, setLoading] = useState(true)

  const loadAll = async (q = '') => {
    setLoading(true)
    try {
      const [ps, us] = await Promise.all([searchPapers(q), getUploads()])
      // 私有存储路径 → 动态签名 URL（展示用）
      const resolved = await Promise.all(
        ps.map(async (p) => {
          if (p.mainFigureUrl) {
            const url = await resolveFigureUrl(p.mainFigureUrl)
            return { ...p, mainFigureUrl: url || p.mainFigureUrl }
          }
          return p
        })
      )
      setPapers(resolved)
      setUploads(us)
      setQuery(q)
    } catch (err) {
      console.error('加载论文失败', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleSearch = (q: string) => {
    loadAll(q)
  }

  const uploadsByPaper = (paperId: string) => uploads.filter((u) => u.paperId === paperId)

  return (
    <div className="space-y-6">
      <SearchPanel onSearch={handleSearch} />

      {/* 分享入口卡片（点击跳转上传页） */}
      <section className="mx-auto max-w-[1280px] px-4 md:px-6">
        <Link to="/upload" className="card card-hover flex items-center gap-4 px-6 py-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-500">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </span>
          <div className="flex-1">
            <h2 className="text-base font-bold text-ink">分享论文 PPT</h2>
            <p className="text-xs text-muted">
              上传组会 PPT 及论文完整信息（题目、作者、DOI、期刊、摘要、框架图等），帮助其他同学快速找到
            </p>
            <p className="mt-1 text-xs font-medium text-orange-600">
              上传 1 份 PPT 赚 1 次下载额度，下载别人的 PPT 会消耗 1 次额度
            </p>
          </div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-muted">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </Link>
      </section>

      {/* 论文展示列表 */}
      <section className="mx-auto max-w-[1280px] px-4 md:px-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
            {query ? (
              <>关于 <span className="text-primary">「{query}」</span> 的搜索结果</>
            ) : (
              '论文展示'
            )}
          </h2>
          <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-muted">
            共 {papers.length} 篇
          </span>
        </div>

        {loading ? (
          <div className="card flex items-center justify-center py-20">
            <span className="spinner h-8 w-8 rounded-full border-2 border-primary/30 border-t-primary" />
          </div>
        ) : papers.length === 0 ? (
          <div className="card flex flex-col items-center justify-center py-20 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-100 text-gray-400">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </div>
            <h3 className="mt-4 text-base font-semibold text-ink">未找到相关论文</h3>
            <p className="mt-1.5 max-w-sm text-sm text-muted">
              试试其他关键词，或者成为第一个上传这篇论文 PPT 的人
            </p>
            <Link to="/upload" className="btn-primary mt-5 px-5 py-2.5 text-sm">
              去分享 PPT
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {papers.map((paper) => (
              <PaperCard
                key={paper.id}
                paper={paper}
                uploads={uploadsByPaper(paper.id)}
                onPreview={(u) => setViewing(u)}
              />
            ))}
          </div>
        )}
      </section>

      {viewing && (
        <PptViewer
          upload={viewing}
          onClose={() => setViewing(null)}
          onNeedCredit={(reason) => {
            if (reason === 'no_credit') {
              alert('下载额度不足：上传 1 份 PPT 可赚 1 次下载额度')
            } else if (reason === 'not_authenticated') {
              alert('请先登录后再下载')
            }
          }}
        />
      )}
    </div>
  )
}

function PaperCard({
  paper,
  uploads,
  onPreview,
}: {
  paper: Paper
  uploads: PptUpload[]
  onPreview: (u: PptUpload) => void
}) {
  const domainColor = DOMAIN_COLORS[paper.domain] ?? 'bg-gray-100 text-gray-600'

  const tamper = paper.tamperCheck
  const tamperBadge = tamper?.status === 'passed'
    ? { text: '已核验', cls: 'bg-emerald-600' }
    : tamper?.status === 'failed'
      ? { text: '检测异常', cls: 'bg-red-500' }
      : { text: '待检测', cls: 'bg-amber-500' }

  // 下载：先服务端校验权益并扣额度，通过才签发签名 URL
  const handleDownload = async (e: React.MouseEvent, u: PptUpload) => {
    e.preventDefault()
    e.stopPropagation()
    const path = u.fileUrl
    if (!path) return
    try {
      const res = await tryDownload(u.id)
      if (!res.ok) {
        if (res.reason === 'no_credit') {
          alert('下载额度不足：上传 1 份 PPT 可赚 1 次下载额度')
        } else if (res.reason === 'not_authenticated') {
          alert('请先登录后再下载')
        } else {
          alert('下载失败，请稍后重试')
        }
        return
      }
      if (path.startsWith('/')) {
        // 静态文件（预置数据）
        window.open(path, '_blank')
        return
      }
      const signed = await cloud.storage.createSignedUrl(path, 60)
      if (signed.data?.signedUrl) window.open(signed.data.signedUrl, '_blank')
    } catch (err) {
      console.error('下载失败', err)
      alert('下载失败，请稍后重试')
    }
  }

  return (
    <Link to={`/paper/${paper.id}`} className="card card-hover flex flex-col overflow-hidden">
      {/* 主视图 / 缩略图 */}
      <div className="relative aspect-[16/9] overflow-hidden bg-gray-100">
        {paper.mainFigureUrl ? (
          <img
            src={paper.mainFigureUrl}
            alt={paper.title}
            className="h-full w-full object-cover"
            onError={(e) => { e.currentTarget.style.display = 'none' }}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-gray-50 to-gray-100 text-gray-300">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
            <span className="text-xs">暂无框架图</span>
          </div>
        )}

        <span className={`absolute top-3 left-3 rounded-full px-2.5 py-1 text-xs font-medium ${domainColor}`}>
          {paper.domain}
        </span>

        <span className={`absolute top-3 right-3 flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-white shadow-sm ${tamperBadge.cls}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-white" />
          {tamperBadge.text}
        </span>
      </div>

      {/* 内容 */}
      <div className="flex flex-1 flex-col p-4">
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-ink">
          {paper.title}
        </h3>

        {paper.authors.length > 0 && (
          <p className="mt-2 line-clamp-1 text-xs text-muted">
            {paper.authors.join(' · ')}
          </p>
        )}

        {paper.venue && (
          <p className="mt-1 line-clamp-1 text-xs text-muted">
            <span className="mr-1 inline-block rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500">期刊</span>
            {paper.venue}
          </p>
        )}

        {paper.publishDate && (
          <p className="mt-1 text-xs text-muted">发表时间：{paper.publishDate}</p>
        )}

        {paper.abstract && (
          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted">
            {paper.abstract}
          </p>
        )}

        {/* 底部：上传者 + 操作按钮 */}
        <div className="mt-auto pt-4">
          {uploads.length > 0 ? (
            <div className="flex items-center justify-between border-t border-line pt-3">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary">
                  {(uploads[0].uploaderName || '?').slice(0, 1)}
                </span>
                <span className="text-xs text-muted">{uploads[0].uploaderName || '匿名'} 分享</span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={(e) => { e.preventDefault(); onPreview(uploads[0]) }}
                  className="btn-ghost flex items-center gap-1 px-3 py-1.5 text-xs"
                >
                  预览
                </button>
                <button
                  onClick={(e) => handleDownload(e, uploads[0])}
                  className="btn-primary flex items-center gap-1 px-3 py-1.5 text-xs"
                >
                  下载
                </button>
              </div>
            </div>
          ) : (
            <div className="border-t border-line pt-3">
              <p className="text-center text-xs text-muted">暂无 PPT</p>
            </div>
          )}
        </div>
      </div>
    </Link>
  )
}
