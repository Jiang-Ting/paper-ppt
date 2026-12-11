import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { Paper, PptUpload, User } from '../types'
import { getPaperById, getUploadsByPaper, updatePaper, updateUpload, resolveFigureUrl, fileToCompressedBase64 } from '../lib/db'
import { cloud } from '../lib/cloud'

interface EditPaperPageProps {
  user: User | null
}

const DOMAINS = [
  '计算机科学', '人工智能', '生物医学', '化学材料', '物理', '数学', '经济管理', '社会科学', '其他',
]

export default function EditPaperPage({ user }: EditPaperPageProps) {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [noPermission, setNoPermission] = useState(false)

  // 表单字段
  const [title, setTitle] = useState('')
  const [authors, setAuthors] = useState('')
  const [doi, setDoi] = useState('')
  const [venue, setVenue] = useState('')
  const [publishDate, setPublishDate] = useState('')
  const [domain, setDomain] = useState(DOMAINS[0])
  const [abstract, setAbstract] = useState('')

  // 原始数据（用于保存时保留未改动的文件路径）
  const [origPaper, setOrigPaper] = useState<Paper | null>(null)
  const [origUpload, setOrigUpload] = useState<PptUpload | null>(null)

  // 文件重传
  const [figureFile, setFigureFile] = useState<File | null>(null)
  const [figureDataUrl, setFigureDataUrl] = useState('')
  // 原框架图解析后的预览 URL（存储路径 → 签名 URL）
  const [figurePreviewUrl, setFigurePreviewUrl] = useState('')
  const [pptFile, setPptFile] = useState<File | null>(null)
  const [pdfFile, setPdfFile] = useState<File | null>(null)

  const [saving, setSaving] = useState(false)

  const figureInputRef = useRef<HTMLInputElement>(null)
  const pptInputRef = useRef<HTMLInputElement>(null)
  const pdfInputRef = useRef<HTMLInputElement>(null)

  const readAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(file)
    })

  useEffect(() => {
    if (!id) return
    ;(async () => {
      setLoading(true)
      try {
        const p = await getPaperById(id)
        if (!p) {
          setNotFound(true)
          return
        }
        // 权限校验：仅本人（或 master）可编辑；owner_id 为空的历史数据按昵称兜底
        const session = await cloud.auth.getSession()
        const uid = session?.data?.user?.id ?? null
        const isOwner = uid && (p.ownerId === uid || (p.ownerId === undefined && p.ownerName === user?.name))
        if (!isOwner && user?.role !== 'master') {
          setNoPermission(true)
          return
        }
        setOrigPaper(p)
        setTitle(p.title)
        setAuthors(p.authors.join(', '))
        setDoi(p.doi ?? '')
        setVenue(p.venue ?? '')
        setPublishDate(p.publishDate ?? '')
        setDomain(p.domain || DOMAINS[0])
        setAbstract(p.abstract ?? '')
        // 原框架图：存储路径 → 签名 URL（预览用，保存时仍写存储路径）
        if (p.mainFigureUrl) {
          resolveFigureUrl(p.mainFigureUrl).then((url) => setFigurePreviewUrl(url)).catch(() => {})
        }

        const ups = await getUploadsByPaper(id)
        if (ups.length > 0) setOrigUpload(ups[0])
      } catch (err) {
        console.error('加载论文失败', err)
        setNotFound(true)
      } finally {
        setLoading(false)
      }
    })()
  }, [id, user])

  const uploadToStorage = async (file: File): Promise<string> => {
    const session = await cloud.auth.getSession()
    const uid = session?.data?.user?.id
    if (!uid) throw new Error('未登录')
    const ext = file.name.split('.').pop() ?? 'bin'
    const rel = `papers/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
    // PPT 与 PDF 统一走 userPath（users/<uid>/）：
    // sharedPath(shared/<uid>/) 的 end-user 写权限当前不生效，会导致上传失败；
    // userPath 已验证可靠可写，且 read=owner_and_admin（owner + master 均可读）。
    const path = cloud.storage.userPath(uid, rel)
    const result = await cloud.storage.upload(path, file, {
      contentType: file.type || 'application/octet-stream',
    })
    if (result.error) throw result.error
    return path
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!origPaper) return
    if (!title.trim() || !authors.trim() || !doi.trim() || !venue.trim() || !abstract.trim()) {
      alert('请填写完整的必填信息（题目、作者、DOI、期刊、摘要）')
      return
    }
    setSaving(true)
    try {
      // 1. 处理框架图（若重传）—— 压缩后转 base64 存数据库（public 读，所有人可见）
      let figureUrl = origPaper.mainFigureUrl
      if (figureFile) {
        figureUrl = await fileToCompressedBase64(figureFile)
      }

      // 2. 处理 PDF（若重传）—— 私有路径
      let pdfPath = origPaper.paperPdfPath
      if (pdfFile) {
        pdfPath = await uploadToStorage(pdfFile)
      }

      // 3. 更新论文
      const updatedPaper: Paper = {
        ...origPaper,
        title: title.trim(),
        authors: authors.split(/[,，;；]/).map((s) => s.trim()).filter(Boolean),
        doi: doi.trim(),
        venue: venue.trim(),
        domain,
        abstract: abstract.trim(),
        mainFigureUrl: figureUrl,
        publishDate: publishDate.trim() || undefined,
        paperPdfPath: pdfPath,
      }
      await updatePaper(updatedPaper)

      // 4. 更新 PPT 上传（若存在且重传了文件）—— 共享路径
      if (origUpload && pptFile) {
        const pptPath = await uploadToStorage(pptFile)
        await updateUpload({
          ...origUpload,
          fileName: pptFile.name,
          fileUrl: pptPath,
        })
      }

      alert('保存成功')
      navigate(`/paper/${id}`)
    } catch (err) {
      // CloudStorageError 是普通对象（非 Error 实例），需单独取 message
      const msg = (err as { message?: string } | Error)?.message || '请重试'
      console.error('保存失败详情', err)
      alert(`保存失败：${msg}`)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-16 text-center md:px-6">
        <div className="card flex items-center justify-center py-20">
          <span className="spinner h-8 w-8 rounded-full border-2 border-primary/30 border-t-primary" />
        </div>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-16 text-center md:px-6">
        <div className="card flex flex-col items-center justify-center py-20">
          <h2 className="text-lg font-bold text-ink">论文不存在</h2>
          <Link to="/" className="btn-primary mt-5 px-5 py-2.5 text-sm">返回首页</Link>
        </div>
      </div>
    )
  }

  if (noPermission) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-16 text-center md:px-6">
        <div className="card flex flex-col items-center justify-center py-20">
          <h2 className="text-lg font-bold text-ink">无权编辑</h2>
          <p className="mt-2 text-sm text-muted">只能编辑自己上传的内容</p>
          <Link to="/me" className="btn-primary mt-5 px-5 py-2.5 text-sm">返回用户中心</Link>
        </div>
      </div>
    )
  }

  return (
    <section className="mx-auto max-w-[1280px] px-4 py-6 md:px-6">
      <Link to="/me" className="mb-4 inline-flex items-center gap-1 text-sm text-muted transition hover:text-primary">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        返回用户中心
      </Link>

      <div className="card overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line px-6 py-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-500">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z" />
            </svg>
          </span>
          <div>
            <h1 className="text-lg font-bold text-ink">编辑论文信息</h1>
            <p className="text-xs text-muted">修改论文信息或重新上传文件，保存后立即生效</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="px-6 pb-6 pt-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">论文题目 <span className="text-red-500">*</span></label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="input" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-ink">作者 <span className="text-red-500">*</span></label>
              <input value={authors} onChange={(e) => setAuthors(e.target.value)} placeholder="多个作者用逗号分隔" className="input" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-ink">DOI 链接 <span className="text-red-500">*</span></label>
              <input value={doi} onChange={(e) => setDoi(e.target.value)} placeholder="如：10.1109/TIFS.2026.3677584" className="input" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-ink">发表期刊/会议 <span className="text-red-500">*</span></label>
              <input value={venue} onChange={(e) => setVenue(e.target.value)} className="input" />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-ink">发表时间</label>
              <input type="date" value={publishDate} onChange={(e) => setPublishDate(e.target.value)} className="input" />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">学科领域 <span className="text-red-500">*</span></label>
              <select value={domain} onChange={(e) => setDomain(e.target.value)} className="input">
                {DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">摘要 <span className="text-red-500">*</span></label>
              <textarea value={abstract} onChange={(e) => setAbstract(e.target.value)} rows={8} className="input resize-y" />
            </div>

            {/* 框架图重传 */}
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">论文展示图（主要框架图）</label>
              <FileDrop
                file={figureFile}
                dataUrl={figureDataUrl || figurePreviewUrl || ''}
                onClick={() => figureInputRef.current?.click()}
                onDrop={async (f) => { setFigureFile(f); setFigureDataUrl(await readAsDataUrl(f)) }}
                placeholder="点击重新上传（不传则保留原图）"
                hint="替换论文的主要框架图"
                image
              />
              <input ref={figureInputRef} type="file" accept="image/*" onChange={async (e) => {
                const f = e.target.files?.[0]; if (f) { setFigureFile(f); setFigureDataUrl(await readAsDataUrl(f)) }
              }} className="hidden" />
            </div>

            {/* PPT 重传 */}
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">PPT 文件</label>
              <FileDrop
                file={pptFile}
                dataUrl=""
                onClick={() => pptInputRef.current?.click()}
                onDrop={(f) => setPptFile(f)}
                placeholder={`当前：${origUpload?.fileName ?? '无'}（点击重新上传）`}
                hint="不传则保留原 PPT"
              />
              <input ref={pptInputRef} type="file" accept=".pptx,.ppt" onChange={(e) => setPptFile(e.target.files?.[0] ?? null)} className="hidden" />
            </div>

            {/* PDF 重传 */}
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">论文 PDF 文件</label>
              <FileDrop
                file={pdfFile}
                dataUrl=""
                onClick={() => pdfInputRef.current?.click()}
                onDrop={(f) => setPdfFile(f)}
                placeholder="点击重新上传（不传则保留）"
                hint="PDF 用于篡改检测比对，仅上传者本人可下载"
              />
              <input ref={pdfInputRef} type="file" accept=".pdf" onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)} className="hidden" />
            </div>

            <div className="md:col-span-2 flex items-center justify-end gap-3 border-t border-line pt-4">
              <Link to="/me" className="btn-ghost px-5 py-2.5 text-sm">取消</Link>
              <button type="submit" disabled={saving} className="btn-primary flex items-center gap-2 px-6 py-2.5 text-sm disabled:opacity-50">
                {saving ? (
                  <>
                    <span className="spinner h-4 w-4 rounded-full border-2 border-white/40 border-t-white" />
                    保存中…
                  </>
                ) : '保存修改'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  )
}

// 文件拖拽组件（与 UploadPage 一致）
function FileDrop({
  file, dataUrl, onClick, onDrop, placeholder, hint, image = false,
}: {
  file: File | null
  dataUrl: string
  onClick: () => void
  onDrop: (file: File) => void
  placeholder: string
  hint: string
  image?: boolean
}) {
  const [dragging, setDragging] = useState(false)
  return (
    <div
      onClick={onClick}
      onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (f) onDrop(f) }}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
        dragging ? 'border-primary bg-primary-soft' : 'border-line bg-gray-50 hover:border-primary/60 hover:bg-primary-soft/50'
      }`}
    >
      {image && dataUrl ? (
        <img src={dataUrl} alt="预览" className="max-h-28 rounded-lg object-contain" />
      ) : file ? (
        <>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
          </svg>
          <p className="mt-2 text-sm font-medium text-primary">{file.name}</p>
        </>
      ) : (
        <>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <p className="mt-2 text-sm text-ink-soft">{placeholder}</p>
          <p className="mt-0.5 text-xs text-muted">{hint}</p>
        </>
      )}
    </div>
  )
}
