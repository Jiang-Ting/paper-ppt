import type { Paper, PptUpload } from '../types'
import { cloud } from './cloud'

// 签名 URL 缓存：path → { url, expireAt }，避免同一张图反复请求签名
const signedUrlCache = new Map<string, { url: string; expireAt: number }>()

/**
 * 从旧签名 URL 中提取存储路径。
 * 签名 URL 形如 .../storage/object/sign/runtime/users/<uid>/...?client_id=...&token=...
 * 存储路径位于 runtime/ 之后、? 之前。
 */
function extractStoragePathFromSignedUrl(url: string): string {
  const marker = '/runtime/'
  const idx = url.indexOf(marker)
  if (idx < 0) return ''
  const after = url.slice(idx + marker.length)
  const qIdx = after.indexOf('?')
  return qIdx >= 0 ? after.slice(0, qIdx) : after
}

/**
 * 把论文展示图字段解析成可展示的 URL。
 * 数据库存的是稳定的存储路径（私有），展示时动态生成签名 URL（最长 1 小时）。
 * - 静态文件（/ 开头）直接返回
 * - 存储路径 → createSignedUrl 动态签名（带缓存，提前 60s 失效刷新）
 * - 旧数据存的是过期签名 URL（http 开头）→ 提取内部存储路径后重新签名
 */
export async function resolveFigureUrl(mainFigureUrl: string): Promise<string> {
  if (!mainFigureUrl) return ''
  // base64 数据直接可用（新数据：框架图以 base64 存数据库，public 读，所有人可见）
  if (mainFigureUrl.startsWith('data:')) return mainFigureUrl
  // 静态文件直接可用
  if (mainFigureUrl.startsWith('/')) return mainFigureUrl

  let path = mainFigureUrl
  // 旧数据的签名 URL：提取内部存储路径，重新签名
  if (mainFigureUrl.startsWith('http://') || mainFigureUrl.startsWith('https://')) {
    const extracted = extractStoragePathFromSignedUrl(mainFigureUrl)
    if (extracted) path = extracted
    else return mainFigureUrl // 无法提取路径，原样返回（由 onerror 兜底）
  }

  // 存储路径 → 动态签名
  const now = Date.now()
  const cached = signedUrlCache.get(path)
  if (cached && cached.expireAt > now + 60_000) return cached.url
  try {
    const res = await cloud.storage.createSignedUrl(path, 3600)
    const url = res.data?.signedUrl ?? ''
    if (url) {
      signedUrlCache.set(path, { url, expireAt: now + 3600_000 })
    }
    return url
  } catch (err) {
    console.error('生成图片签名 URL 失败', err)
    return ''
  }
}

/**
 * 把图片文件压缩后转成 base64（JPEG，最长边 1200px，质量 0.82）。
 * 框架图以 base64 存数据库（papers 表 public 读），这样所有登录用户和匿名访客都能直接看到，
 * 彻底规避签名 URL 1 小时过期 + 私有路径他人不可读两个问题。
 */
export function fileToCompressedBase64(file: File, maxEdge = 1200, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('解析图片失败'))
      img.onload = () => {
        let { width, height } = img
        const scale = Math.min(1, maxEdge / Math.max(width, height))
        width = Math.round(width * scale)
        height = Math.round(height * scale)
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) { resolve(reader.result as string); return }
        ctx.drawImage(img, 0, 0, width, height)
        try {
          resolve(canvas.toDataURL('image/jpeg', quality))
        } catch {
          resolve(reader.result as string) // 兜底：直接返回原图
        }
      }
      img.src = reader.result as string
    }
    reader.readAsDataURL(file)
  })
}

// ===== 云数据库数据层 =====
// papers 表：论文（public 读，owner 写）
// uploads 表：PPT 上传记录（public 读，owner 写）

// 数据库行 → Paper
function rowToPaper(row: any): Paper {
  return {
    id: row.id,
    title: row.title,
    authors: Array.isArray(row.authors) ? row.authors : [],
    doi: row.doi ?? '',
    venue: row.venue ?? '',
    domain: row.domain ?? '',
    abstract: row.abstract ?? '',
    mainFigureUrl: row.main_figure_url ?? '',
    publishDate: row.publish_date ?? '',
    paperPdfPath: row.paper_pdf_path ?? undefined,
    tamperCheck: { status: row.tamper_status ?? 'pending' },
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
    ownerName: row.owner_name ?? '',
    ownerId: row.owner_id ?? undefined,
  }
}

// 数据库行 → PptUpload
function rowToUpload(row: any): PptUpload {
  return {
    id: row.id,
    paperId: row.paper_id,
    fileName: row.file_name,
    fileUrl: row.file_path ?? undefined,
    uploaderName: row.owner_name ?? '',
    uploaderId: row.owner_id ?? undefined,
    previewSlides: Array.isArray(row.preview_slides) ? row.preview_slides : [],
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  }
}

// ===== 论文表 =====
export async function getPapers(): Promise<Paper[]> {
  const { data, error } = await cloud.database
    .from('papers')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(rowToPaper)
}

export async function getPaperById(id: string): Promise<Paper | undefined> {
  const { data, error } = await cloud.database
    .from('papers')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data ? rowToPaper(data) : undefined
}

export async function addPaper(paper: Paper): Promise<Paper> {
  // 昵称从 app_users 读（服务端），fallback 到 session.user.name，再 fallback 到邮箱
  let ownerName: string | null = null
  try {
    const profile = await getMyProfile()
    ownerName = profile.name
  } catch {
    /* ignore */
  }
  if (!ownerName) {
    const session = await cloud.auth.getSession()
    ownerName = session?.data?.user?.name ?? null
  }
  const row: Record<string, unknown> = {
    id: paper.id,
    title: paper.title,
    authors: paper.authors,
    doi: paper.doi,
    venue: paper.venue,
    domain: paper.domain,
    abstract: paper.abstract,
    main_figure_url: paper.mainFigureUrl,
    publish_date: paper.publishDate,
    paper_pdf_path: paper.paperPdfPath ?? null,
    tamper_status: paper.tamperCheck?.status ?? 'pending',
    owner_name: ownerName,
  }
  const { error } = await cloud.database.from('papers').insert(row as never)
  if (error) throw error
  return paper
}

// ===== 上传表 =====
export async function getUploads(): Promise<PptUpload[]> {
  const { data, error } = await cloud.database
    .from('uploads')
    .select('*')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(rowToUpload)
}

export async function getUploadsByPaper(paperId: string): Promise<PptUpload[]> {
  const { data, error } = await cloud.database
    .from('uploads')
    .select('*')
    .eq('paper_id', paperId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(rowToUpload)
}

export async function addUpload(upload: PptUpload): Promise<PptUpload> {
  let ownerName: string | null = null
  try {
    const profile = await getMyProfile()
    ownerName = profile.name
  } catch {
    /* ignore */
  }
  if (!ownerName) {
    const session = await cloud.auth.getSession()
    ownerName = session?.data?.user?.name ?? null
  }
  const row: Record<string, unknown> = {
    id: upload.id,
    paper_id: upload.paperId,
    file_name: upload.fileName,
    file_path: upload.fileUrl ?? null,
    preview_slides: upload.previewSlides ?? [],
    owner_name: ownerName,
  }
  const { error } = await cloud.database.from('uploads').insert(row as never)
  if (error) throw error
  return upload
}

// ===== 搜索 =====
// 按标题、作者、DOI、领域、摘要模糊匹配（客户端过滤，数据量小）
export async function searchPapers(query: string): Promise<Paper[]> {
  const q = query.trim().toLowerCase()
  const papers = await getPapers()
  if (!q) return papers
  return papers.filter((p) => {
    const haystack = [
      p.title,
      p.authors.join(' '),
      p.doi ?? '',
      p.domain,
      p.abstract ?? '',
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
}

// ===== 下载权益（服务端鉴权，防前端伪造）=====
// 通过 SECURITY DEFINER 函数在数据库层校验/扣减额度，前端只拿结果

export interface DownloadResult {
  ok: boolean
  reason: 'owner' | 'consumed' | 'no_credit' | 'not_authenticated' | 'not_found'
  balance?: number
}

// 查询当前用户剩余下载额度
export async function getCredits(): Promise<number> {
  const { data, error } = await cloud.database.rpc('get_credits')
  if (error) throw error
  return typeof data === 'number' ? data : 0
}

// 上传成功后 +1 额度（服务端原子操作）
export async function grantUploadCredit(): Promise<number> {
  const { data, error } = await cloud.database.rpc('grant_upload_credit')
  if (error) throw error
  return typeof data === 'number' ? data : 0
}

// 尝试下载：校验权益并扣 1 额度（原子操作，防并发超扣）
export async function tryDownload(uploadId: string): Promise<DownloadResult> {
  const { data, error } = await cloud.database.rpc('try_download', {
    p_upload_id: uploadId,
  } as never)
  if (error) throw error
  return (data ?? { ok: false, reason: 'not_authenticated' }) as DownloadResult
}

// 生成唯一 id
export function genId(prefix = 'id'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

// ===== 角色 / 权限（服务端识别，防前端伪造）=====

// 查询当前用户角色（anon / user / master）
export async function getMyRole(): Promise<'anon' | 'user' | 'master'> {
  const { data, error } = await cloud.database.rpc('get_my_role')
  if (error) throw error
  return (typeof data === 'string' ? data : 'anon') as 'anon' | 'user' | 'master'
}

// 登录后用邮箱认领 master 身份（服务端校验邮箱是否在 master 白名单）
export async function claimMaster(email: string): Promise<boolean> {
  const { data, error } = await cloud.database.rpc('claim_master', {
    p_email: email,
  } as never)
  if (error) throw error
  return data === true
}

// ===== 下载日志 =====

export interface DownloadLog {
  id: number
  uploadId: string
  paperId?: string
  downloaderId: string
  downloaderName?: string
  fileName?: string
  createdAt: number
}

// 查询当前用户的下载记录（master 可看全部）
export async function getDownloadLogs(): Promise<DownloadLog[]> {
  const { data, error } = await cloud.database
    .from('download_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  return (data ?? []).map((row: any) => ({
    id: row.id,
    uploadId: row.upload_id,
    paperId: row.paper_id ?? undefined,
    downloaderId: row.downloader_id,
    downloaderName: row.downloader_name ?? undefined,
    fileName: row.file_name ?? undefined,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
  }))
}

// ===== 用户列表（master 专属）=====

export interface AppUser {
  user_id: string
  email?: string
  name?: string
  role: 'master' | 'user'
  first_seen_at?: string
  last_seen_at?: string
}

// 登录后记录/更新当前用户（服务端 SECURITY DEFINER，只写 auth.uid() 自己的行）
export async function upsertAppUser(name?: string): Promise<void> {
  const { error } = await cloud.database.rpc('upsert_app_user', {
    p_name: name ?? null,
  } as never)
  if (error) throw error
}

// 列出全部注册用户（服务端校验 master，非 master 返回空数组）
export async function listAppUsers(): Promise<AppUser[]> {
  const { data, error } = await cloud.database.rpc('list_app_users')
  if (error) throw error
  if (Array.isArray(data)) return data as AppUser[]
  return []
}

// ===== 昵称 / 个人资料 =====

export interface MyProfile {
  name: string | null
  email: string
  role: 'anon' | 'master' | 'user'
}

// 获取当前用户个人资料（昵称/邮箱/角色，服务端读取）
export async function getMyProfile(): Promise<MyProfile> {
  const { data, error } = await cloud.database.rpc('get_my_profile')
  if (error) throw error
  return (data ?? { name: null, email: '', role: 'anon' }) as MyProfile
}

// 设置昵称（服务端校验唯一性，同步更新已上传内容的 owner_name）
export async function setNickname(name: string): Promise<{ name: string; role: string }> {
  const { data, error } = await cloud.database.rpc('set_nickname', {
    p_name: name,
  } as never)
  if (error) throw error
  return (data ?? { name, role: 'user' }) as { name: string; role: string }
}

// ===== 我的内容 / 编辑 =====

// 获取当前登录用户的 uid（auth.uid()）
export async function getCurrentUid(): Promise<string | null> {
  const session = await cloud.auth.getSession()
  return session?.data?.user?.id ?? null
}

// 查询当前用户上传的论文（按 owner_id 匹配）
export async function getMyPapers(): Promise<Paper[]> {
  const uid = await getCurrentUid()
  if (!uid) return []
  const { data, error } = await cloud.database
    .from('papers')
    .select('*')
    .eq('owner_id', uid)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(rowToPaper)
}

// 查询当前用户上传的 PPT（按 owner_id 匹配）
export async function getMyUploads(): Promise<PptUpload[]> {
  const uid = await getCurrentUid()
  if (!uid) return []
  const { data, error } = await cloud.database
    .from('uploads')
    .select('*')
    .eq('owner_id', uid)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(rowToUpload)
}

// 更新论文信息（服务端校验 owner_id，仅本人可改）
export async function updatePaper(paper: Paper): Promise<void> {
  const row: Record<string, unknown> = {
    title: paper.title,
    authors: paper.authors,
    doi: paper.doi,
    venue: paper.venue,
    domain: paper.domain,
    abstract: paper.abstract,
    main_figure_url: paper.mainFigureUrl,
    publish_date: paper.publishDate ?? '',
  }
  const { error } = await cloud.database.rpc('update_paper', {
    p_id: paper.id,
    p_patch: row,
  } as never)
  if (error) throw error
}

// 更新 PPT 上传信息（服务端校验 owner_id，仅本人可改）
export async function updateUpload(upload: PptUpload): Promise<void> {
  const row: Record<string, unknown> = {
    file_name: upload.fileName,
    file_path: upload.fileUrl ?? null,
    preview_slides: upload.previewSlides ?? [],
  }
  const { error } = await cloud.database.rpc('update_upload', {
    p_id: upload.id,
    p_patch: row,
  } as never)
  if (error) throw error
}
