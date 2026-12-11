import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Paper, PptUpload, User } from '../types'
import PptViewer from '../components/PptViewer'
import { getPaperById, getUploadsByPaper, tryDownload, getCurrentUid, resolveFigureUrl } from '../lib/db'
import { cloud } from '../lib/cloud'

interface PaperDetailPageProps {
  user: User | null
}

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

export default function PaperDetailPage({ user }: PaperDetailPageProps) {
  const { id } = useParams<{ id: string }>()
  const [paper, setPaper] = useState<Paper | null>(null)
  const [uploads, setUploads] = useState<PptUpload[]>([])
  const [viewing, setViewing] = useState<PptUpload | null>(null)
  const [loading, setLoading] = useState(true)
  const [currentUid, setCurrentUid] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    ;(async () => {
      setLoading(true)
      try {
        const p = await getPaperById(id)
        if (p) {
          // 私有存储路径 → 动态签名 URL（展示用）
          if (p.mainFigureUrl) {
            const url = await resolveFigureUrl(p.mainFigureUrl)
            if (url) p.mainFigureUrl = url
          }
          setPaper(p)
          setUploads(await getUploadsByPaper(id))
        } else {
          setPaper(null)
        }
        // 获取当前登录用户 uid，用于判断是否为上传者本人
        if (user) {
          getCurrentUid().then(setCurrentUid).catch(() => {})
        }
      } catch (err) {
        console.error('加载论文详情失败', err)
      } finally {
        setLoading(false)
      }
    })()
  }, [id, user])

  if (loading) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-16 text-center md:px-6">
        <div className="card flex items-center justify-center py-20">
          <span className="spinner h-8 w-8 rounded-full border-2 border-primary/30 border-t-primary" />
        </div>
      </div>
    )
  }

  if (!paper) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-16 text-center md:px-6">
        <div className="card flex flex-col items-center justify-center py-20">
          <h2 className="text-lg font-bold text-ink">论文不存在或已被删除</h2>
          <Link to="/" className="btn-primary mt-5 px-5 py-2.5 text-sm">返回首页</Link>
        </div>
      </div>
    )
  }

  const domainColor = DOMAIN_COLORS[paper.domain] ?? 'bg-gray-100 text-gray-600'
  const tamper = paper.tamperCheck
  const tamperBadge = tamper?.status === 'passed'
    ? { text: '已核验', cls: 'bg-emerald-600', desc: '论文展示图与内容核验通过' }
    : tamper?.status === 'failed'
      ? { text: '检测异常', cls: 'bg-red-500', desc: '论文展示图与内容不一致' }
      : { text: '待检测', cls: 'bg-amber-500', desc: '尚未进行篡改检测' }

  // 是否为上传者本人（只有上传者本人可下载自己的论文 PDF）
  const isOwner = !!currentUid && !!paper.ownerId && currentUid === paper.ownerId

  const openSignedUrl = async (path?: string) => {
    if (!path) return
    if (path.startsWith('/')) {
      window.open(path, '_blank')
      return
    }
    const signed = await cloud.storage.createSignedUrl(path, 60)
    if (signed.data?.signedUrl) window.open(signed.data.signedUrl, '_blank')
  }

  // 受控下载：先服务端校验权益并扣额度，通过才签发签名 URL
  const handleDownloadPpt = async (u: PptUpload) => {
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
      await openSignedUrl(u.fileUrl)
    } catch (err) {
      console.error('下载失败', err)
      alert('下载失败，请稍后重试')
    }
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 md:px-6">
      {/* 返回 */}
      <Link to="/" className="mb-4 inline-flex items-center gap-1 text-sm text-muted transition hover:text-primary">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        返回首页
      </Link>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 左侧：框架图 */}
        <div className="lg:col-span-2">
          <div className="card overflow-hidden">
            <div className="relative aspect-[16/9] bg-gray-100">
              {paper.mainFigureUrl ? (
                <img src={paper.mainFigureUrl} alt={paper.title} className="h-full w-full object-contain" onError={(e) => { e.currentTarget.style.display = 'none' }} />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-gray-300">
                  <span>暂无框架图</span>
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

            {/* 摘要 */}
            <div className="p-6">
              <h3 className="mb-2 text-sm font-semibold text-ink">摘要</h3>
              <p className="text-sm leading-relaxed text-muted">{paper.abstract}</p>
            </div>
          </div>

          {/* PPT 区域 */}
          {uploads.length > 0 && (
            <div className="card mt-6 p-6">
              <h3 className="mb-3 text-sm font-semibold text-ink">组会 / 学习 PPT</h3>
              <div className="space-y-3">
                {uploads.map((u) => (
                  <div key={u.id} className="flex items-center gap-3 rounded-xl border border-line bg-gray-50 p-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                      </svg>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{u.fileName}</p>
                      <p className="text-xs text-muted">{u.uploaderName || '匿名'} 分享</p>
                    </div>
                    <button
                      onClick={() => setViewing(u)}
                      className="btn-ghost flex items-center gap-1.5 px-4 py-2 text-sm"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                      在线预览
                    </button>
                    <button
                      onClick={() => handleDownloadPpt(u)}
                      className="btn-primary flex items-center gap-1.5 px-4 py-2 text-sm"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" y1="15" x2="12" y2="3" />
                      </svg>
                      下载
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 右侧：论文信息 */}
        <div className="space-y-4">
          <div className="card p-6">
            <h1 className="text-lg font-bold leading-snug text-ink">{paper.title}</h1>

            {/* 篡改检测状态 */}
            <div className={`mt-3 flex items-start gap-2 rounded-lg p-3 text-xs ${tamper?.status === 'passed' ? 'bg-emerald-50 text-emerald-700' : tamper?.status === 'failed' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
              <div>
                <p className="font-semibold">{tamperBadge.text}</p>
                <p className="mt-0.5 opacity-80">{tamperBadge.desc}</p>
              </div>
            </div>

            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-xs font-medium text-muted">作者</dt>
                <dd className="mt-0.5 text-ink-soft">{paper.authors.join('、')}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-muted">发表时间</dt>
                <dd className="mt-0.5 text-ink-soft">{paper.publishDate ?? paper.year ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-muted">发表期刊 / 会议</dt>
                <dd className="mt-0.5 text-ink-soft">{paper.venue}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-muted">学科领域</dt>
                <dd className="mt-0.5">
                  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${domainColor}`}>
                    {paper.domain}
                  </span>
                </dd>
              </div>
              {paper.doi && (
                <div>
                  <dt className="text-xs font-medium text-muted">DOI</dt>
                  <dd className="mt-0.5">
                    <a
                      href={paper.doi.startsWith('http') ? paper.doi : `https://doi.org/${paper.doi}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary hover:underline"
                    >
                      {paper.doi}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {/* 上传者信息 */}
          {uploads.length > 0 && (
            <div className="card p-6">
              <h3 className="mb-3 text-sm font-semibold text-ink">上传作者</h3>
              {uploads.map((u) => (
                <div key={u.id} className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-base font-semibold text-white">
                    {(u.uploaderName || '?').slice(0, 1)}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-ink">{u.uploaderName || '匿名'}</p>
                    <p className="text-xs text-muted">
                      上传于 {new Date(u.createdAt).toLocaleDateString('zh-CN')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 论文 PDF（仅上传者本人可下载，用于篡改检测比对） */}
          {paper.paperPdfPath && (
            <div className="card p-6">
              <h3 className="mb-3 text-sm font-semibold text-ink">论文 PDF</h3>
              {isOwner ? (
                <button
                  onClick={() => openSignedUrl(paper.paperPdfPath)}
                  className="btn-primary flex w-full items-center justify-center gap-1.5 py-2.5 text-sm"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                  下载论文 PDF
                </button>
              ) : (
                <p className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-line bg-gray-50 py-2.5 text-xs text-muted">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  论文 PDF 仅供上传者用于篡改检测比对，不对外提供下载
                </p>
              )}
            </div>
          )}
        </div>
      </div>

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
