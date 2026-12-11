import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Paper, PptUpload, User } from '../types'
import { genId, grantUploadCredit, fileToCompressedBase64 } from '../lib/db'
import { cloud } from '../lib/cloud'

interface UploadPageProps {
  user: User | null
  onUploaded: (paper: Paper, upload: PptUpload) => void
  onRequireLogin: () => void
}

const DOMAINS = [
  '计算机科学', '人工智能', '生物医学', '化学材料', '物理', '数学', '经济管理', '社会科学', '其他',
]

export default function UploadPage({ user, onUploaded, onRequireLogin }: UploadPageProps) {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [authors, setAuthors] = useState('')
  const [doi, setDoi] = useState('')
  const [venue, setVenue] = useState('')
  const [publishDate, setPublishDate] = useState('')
  const [domain, setDomain] = useState(DOMAINS[0])
  const [abstract, setAbstract] = useState('')
  const [pptFile, setPptFile] = useState<File | null>(null)
  const [figureFile, setFigureFile] = useState<File | null>(null)      // 论文展示图（主框架图）
  const [figureDataUrl, setFigureDataUrl] = useState('')
  const [pdfFile, setPdfFile] = useState<File | null>(null)            // 论文 PDF
  const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  const pptInputRef = useRef<HTMLInputElement>(null)
  const figureInputRef = useRef<HTMLInputElement>(null)
  const pdfInputRef = useRef<HTMLInputElement>(null)

  const readAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(file)
    })

  const handleFigureChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setFigureFile(file)
    setFigureDataUrl(await readAsDataUrl(file))
  }

  const validate = (): string[] => {
    const errs: string[] = []
    if (!title.trim()) errs.push('论文题目')
    if (!authors.trim()) errs.push('作者')
    if (!doi.trim()) errs.push('DOI 链接')
    if (!venue.trim()) errs.push('发表期刊/会议')
    if (!abstract.trim()) errs.push('摘要')
    if (!pptFile) errs.push('PPT 文件')
    if (!figureFile) errs.push('论文展示图（主要框架图）')
    if (!pdfFile) errs.push('论文 PDF 文件')
    return errs
  }

  // 上传 PPT 到云存储私有（userPath）路径：owner + admin 可读写。
  // 注：sharedPath(shared/<uid>/) 的 end-user 写权限在当前存储服务端不生效，
  // 会导致普通用户上传失败；userPath(users/<uid>/) 已验证可靠可写，
  // 且 read=owner_and_admin（上传者本人 + master 均可预览），满足当前需求。
  const uploadPptToStorage = async (file: File): Promise<string> => {
    const session = await cloud.auth.getSession()
    const uid = session?.data?.user?.id
    if (!uid) throw new Error('未登录')
    const ext = file.name.split('.').pop() ?? 'bin'
    const path = cloud.storage.userPath(uid, `papers/${genId('f')}.${ext}`)
    const result = await cloud.storage.upload(path, file, {
      contentType: file.type || 'application/octet-stream',
    })
    if (result.error) throw result.error
    return path
  }

  // 上传 PDF 到云存储私有（userPath）路径：仅上传者本人 + master 可读，用于篡改检测比对
  const uploadPdfToStorage = async (file: File): Promise<string> => {
    const session = await cloud.auth.getSession()
    const uid = session?.data?.user?.id
    if (!uid) throw new Error('未登录')
    const ext = file.name.split('.').pop() ?? 'bin'
    const path = cloud.storage.userPath(uid, `papers/${genId('f')}.${ext}`)
    const result = await cloud.storage.upload(path, file, {
      contentType: file.type || 'application/octet-stream',
    })
    if (result.error) throw result.error
    return path
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) {
      onRequireLogin()
      return
    }
    const errs = validate()
    if (errs.length) {
      setErrors(errs)
      alert(`以下必填项未填写：${errs.join('、')}`)
      return
    }
    setErrors([])
    setUploading(true)
    try {
      // PPT 走 sharedPath（所有登录用户可读）；PDF 走 userPath（私有）；框架图 base64 存库
      const pptPath = await uploadPptToStorage(pptFile!)
      const figureBase64 = await fileToCompressedBase64(figureFile!)
      const pdfPath = await uploadPdfToStorage(pdfFile!)

      const paper: Paper = {
        id: genId('paper'),
        title: title.trim(),
        authors: authors.split(/[,，;；]/).map((s) => s.trim()).filter(Boolean),
        doi: doi.trim(),
        venue: venue.trim(),
        domain,
        abstract: abstract.trim(),
        mainFigureUrl: figureBase64,
        publishDate: publishDate.trim() || undefined,
        paperPdfPath: pdfPath,
        tamperCheck: { status: 'pending' },
        createdAt: Date.now(),
      }

      const upload: PptUpload = {
        id: genId('upload'),
        paperId: paper.id,
        fileName: pptFile!.name,
        fileUrl: pptPath,
        uploaderName: user.name,
        createdAt: Date.now(),
      }

      onUploaded(paper, upload)
      // 上传成功 → 服务端 +1 下载额度（上传 1 换下载 1）
      try {
        await grantUploadCredit()
      } catch (err) {
        console.error('发放下载额度失败', err)
      }
      navigate('/')
    } catch (err) {
      const msg = (err as { message?: string } | Error)?.message || '请重试'
      console.error('上传失败详情', err)
      alert(`上传失败：${msg}`)
    } finally {
      setUploading(false)
    }
  }

  const fieldError = (name: string) =>
    errors.includes(name) ? 'border-red-400 ring-1 ring-red-200' : ''

  return (
    <section className="mx-auto max-w-[1280px] px-4 py-6 md:px-6">
      {/* 返回 */}
      <Link to="/" className="mb-4 inline-flex items-center gap-1 text-sm text-muted transition hover:text-primary">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        返回首页
      </Link>

      <div className="card overflow-hidden">
        {/* 头部 */}
        <div className="flex items-center gap-3 border-b border-line px-6 py-5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-500">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </span>
          <div>
            <h1 className="text-lg font-bold text-ink">分享论文 PPT</h1>
            <p className="text-xs text-muted">
              上传组会 PPT 及论文完整信息，带 <span className="text-red-500">*</span> 均为必填项
            </p>
            <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-medium text-orange-600">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 2v4" />
                <path d="M12 18v4" />
                <path d="M4.93 4.93l2.83 2.83" />
                <path d="M16.24 16.24l2.83 2.83" />
                <path d="M2 12h4" />
                <path d="M18 12h4" />
                <path d="M4.93 19.07l2.83-2.83" />
                <path d="M16.24 7.76l2.83-2.83" />
              </svg>
              上传 1 份 PPT 赚 1 次下载额度
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="fade-up px-6 pb-6 pt-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* 论文题目 */}
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">
                论文题目 <span className="text-red-500">*</span>
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="如：Attention Is All You Need"
                className={`input ${fieldError('论文题目')}`}
              />
            </div>

            {/* 作者 */}
            <div>
              <label className="mb-1 block text-sm font-medium text-ink">
                作者 <span className="text-red-500">*</span>
              </label>
              <input
                value={authors}
                onChange={(e) => setAuthors(e.target.value)}
                placeholder="多个作者用逗号分隔"
                className={`input ${fieldError('作者')}`}
              />
            </div>

            {/* DOI */}
            <div>
              <label className="mb-1 block text-sm font-medium text-ink">
                DOI 链接 <span className="text-red-500">*</span>
              </label>
              <input
                value={doi}
                onChange={(e) => setDoi(e.target.value)}
                placeholder="如：10.1109/TIFS.2026.3677584"
                className={`input ${fieldError('DOI 链接')}`}
              />
            </div>

            {/* 期刊/会议 */}
            <div>
              <label className="mb-1 block text-sm font-medium text-ink">
                发表期刊/会议 <span className="text-red-500">*</span>
              </label>
              <input
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="如：IEEE TIFS / CVPR 2026"
                className={`input ${fieldError('发表期刊/会议')}`}
              />
            </div>

            {/* 发表时间 */}
            <div>
              <label className="mb-1 block text-sm font-medium text-ink">发表时间</label>
              <input
                type="date"
                value={publishDate}
                onChange={(e) => setPublishDate(e.target.value)}
                className="input"
              />
            </div>

            {/* 领域 */}
            <div>
              <label className="mb-1 block text-sm font-medium text-ink">
                学科领域 <span className="text-red-500">*</span>
              </label>
              <select value={domain} onChange={(e) => setDomain(e.target.value)} className="input">
                {DOMAINS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            {/* 摘要 */}
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">
                摘要 <span className="text-red-500">*</span>
              </label>
              <textarea
                value={abstract}
                onChange={(e) => setAbstract(e.target.value)}
                rows={8}
                placeholder="粘贴论文摘要（摘要通常较长，可多行输入）"
                className={`input resize-y ${fieldError('摘要')}`}
              />
            </div>

            {/* 论文展示图（主框架图） */}
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">
                论文展示图（主要框架图）<span className="text-red-500">*</span>
              </label>
              <FileDrop
                file={figureFile}
                dataUrl={figureDataUrl}
                onClick={() => figureInputRef.current?.click()}
                onDrop={async (f) => { setFigureFile(f); setFigureDataUrl(await readAsDataUrl(f)) }}
                placeholder="上传论文的主要框架图 / 模型架构图"
                hint="此图将作为论文卡片的主视图，用于确认论文内容"
                error={errors.includes('论文展示图（主要框架图）')}
                image
              />
              <input
                ref={figureInputRef}
                type="file"
                accept="image/*"
                onChange={handleFigureChange}
                className="hidden"
              />
            </div>

            {/* PPT 文件 */}
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">
                PPT 文件 <span className="text-red-500">*</span>（.pptx）
              </label>
              <FileDrop
                file={pptFile}
                dataUrl=""
                onClick={() => pptInputRef.current?.click()}
                onDrop={(f) => setPptFile(f)}
                placeholder="点击或拖拽上传 PPT 文件"
                hint="支持 .pptx / .ppt 格式"
                error={errors.includes('PPT 文件')}
              />
              <input
                ref={pptInputRef}
                type="file"
                accept=".pptx,.ppt"
                onChange={(e) => setPptFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </div>

            {/* 论文 PDF */}
            <div className="md:col-span-2">
              <label className="mb-1 block text-sm font-medium text-ink">
                论文 PDF 文件 <span className="text-red-500">*</span>
              </label>
              <FileDrop
                file={pdfFile}
                dataUrl=""
                onClick={() => pdfInputRef.current?.click()}
                onDrop={(f) => setPdfFile(f)}
                placeholder="点击或拖拽上传论文 PDF"
                hint="PDF 将用于篡改检测比对，仅上传者本人可下载"
                error={errors.includes('论文 PDF 文件')}
              />
              <input
                ref={pdfInputRef}
                type="file"
                accept=".pdf"
                onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </div>

            {/* 提交 */}
            <div className="md:col-span-2 flex items-center justify-end gap-3 border-t border-line pt-4">
              {!user && <span className="text-xs text-muted">需登录后才能上传分享</span>}
              <button
                type="submit"
                disabled={uploading}
                className="btn-primary flex items-center gap-2 px-6 py-2.5 text-sm disabled:opacity-50"
              >
                {uploading ? (
                  <>
                    <span className="spinner h-4 w-4 rounded-full border-2 border-white/40 border-t-white" />
                    上传中…
                  </>
                ) : (
                  '发布分享'
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  )
}

// 通用文件拖拽/选择组件
function FileDrop({
  file,
  dataUrl,
  onClick,
  onDrop,
  placeholder,
  hint,
  error,
  image = false,
}: {
  file: File | null
  dataUrl: string
  onClick: () => void
  onDrop: (file: File) => void
  placeholder: string
  hint: string
  error: boolean
  image?: boolean
}) {
  const [dragging, setDragging] = useState(false)
  return (
    <div
      onClick={onClick}
      onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const f = e.dataTransfer.files?.[0]
        if (f) onDrop(f)
      }}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
        dragging
          ? 'border-primary bg-primary-soft'
          : error
            ? 'border-red-300 bg-red-50/50'
            : 'border-line bg-gray-50 hover:border-primary/60 hover:bg-primary-soft/50'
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
