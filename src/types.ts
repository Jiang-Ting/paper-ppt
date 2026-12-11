// 论文 PPT 检索/分享平台 —— 数据模型

export interface Paper {
  id: string
  title: string            // 论文题目（必填）
  authors: string[]        // 作者列表（必填）
  doi: string              // DOI 链接（必填）
  venue: string            // 发表期刊/会议（必填）
  domain: string           // 学科领域（必填）
  abstract: string         // 摘要（必填）
  mainFigureUrl: string    // 论文展示图 / 主要框架图（必填）
  year?: number            // 年份（可选）
  publishDate?: string     // 发表时间（如 2026-11-03）
  paperPdfPath?: string    // 论文 PDF 的云存储路径（仅管理员可下载）
  // 篡改检测相关（预留，后期接入真实检测）
  tamperCheck?: {
    status: 'pending' | 'passed' | 'failed'  // 检测状态
    checkedAt?: number
    confidence?: number    // 置信度 0-1
  }
  ownerName?: string       // 上传者昵称
  ownerId?: string         // 上传者 uid（auth.uid()），用于判断编辑权限
  createdAt: number
}

// 用户上传的 PPT，关联到某篇论文
export interface PptUpload {
  id: string
  paperId: string          // 关联的论文 id
  fileName: string         // 原始文件名
  fileUrl?: string         // PPT 文件的云存储路径或公开 URL
  uploaderName: string     // 上传者昵称
  uploaderId?: string      // 上传者 uid（auth.uid()），用于判断编辑权限
  previewSlides?: string[] // 在线预览的逐页图片 URL
  createdAt: number
}

export interface User {
  name: string
  email?: string
  role: 'master' | 'user'  // 角色：master=网站所有者(最高权限)，user=普通用户
  isAdmin: boolean         // 兼容字段，role === 'master' 时为 true
}
