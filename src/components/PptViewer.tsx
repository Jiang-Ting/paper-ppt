import { useEffect, useRef, useState } from 'react'
import type { PptUpload } from '../types'
import { cloud } from '../lib/cloud'
import { tryDownload } from '../lib/db'

interface PptViewerProps {
  upload: PptUpload
  onClose: () => void
  onNeedCredit?: (reason: string) => void
}

export default function PptViewer({ upload, onClose, onNeedCredit }: PptViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [downloading, setDownloading] = useState(false)

  // 从云存储下载 pptx，用 PPTXjs v2 逐页渲染（支持图表/SmartArt/表格/公式）
  useEffect(() => {
    let cancelled = false
    let viewer: { destroy: () => void } | null = null
    ;(async () => {
      setLoading(true)
      setError('')
      try {
        const path = upload.fileUrl
        if (!path) {
          setError('文件不存在')
          return
        }

        // 下载文件内容（ArrayBuffer）
        let buf: ArrayBuffer
        if (path.startsWith('/')) {
          // 旧数据兼容：预置静态文件
          const res = await fetch(path)
          buf = await res.arrayBuffer()
        } else {
          const { data, error: dlErr } = await cloud.storage.download(path)
          if (dlErr) {
            console.error('PPT 下载失败详情', path, dlErr)
            setError('文件读取失败，请稍后重试')
            return
          }
          if (!data) {
            setError('文件读取失败，请稍后重试')
            return
          }
          buf = await data.arrayBuffer()
        }

        if (cancelled || !containerRef.current) return

        // 懒加载 PPTXjs v2（独立分包，不拖累主包体积）
        const { PptxViewer } = await import('@meshesha/pptxjs')

        const instance = new PptxViewer(containerRef.current, {
          mode: 'list',          // 滚动列出所有页
          scale: 'fit',          // 自适应容器宽度
          keyboard: false,       // 键盘交给外层 Esc 处理，避免冲突
          showProgress: true,
        })
        viewer = instance

        instance.on('error', ({ error: e }) => {
          if (!cancelled) setError(e?.message || '该 PPT 暂不支持在线预览，可下载原文件查看')
        })

        await instance.load(buf)
      } catch (err) {
        console.error('PPT 预览失败', err)
        const msg = err instanceof Error ? err.message : String(err)
        if (!cancelled) setError(msg || '该 PPT 暂不支持在线预览，可下载原文件查看')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
      viewer?.destroy()
    }
  }, [upload.fileUrl])

  const handleDownload = async () => {
    const path = upload.fileUrl
    if (!path) return
    setDownloading(true)
    try {
      // 服务端校验下载权益（上传者本人 / 扣 1 额度），通过后才签发签名 URL
      const res = await tryDownload(upload.id)
      if (!res.ok) {
        if (res.reason === 'no_credit') {
          onNeedCredit?.('no_credit')
        } else if (res.reason === 'not_authenticated') {
          onNeedCredit?.('not_authenticated')
        } else {
          alert('下载失败，请稍后重试')
        }
        return
      }
      // 旧数据兼容：path 以 '/' 开头为预置静态文件，直接打开
      if (path.startsWith('/')) {
        window.open(path, '_blank')
        return
      }
      const signed = await cloud.storage.createSignedUrl(path, 60)
      if (signed.data?.signedUrl) window.open(signed.data.signedUrl, '_blank')
      else alert('文件获取失败，请稍后重试')
    } catch (err) {
      console.error('下载失败', err)
      alert('下载失败，请稍后重试')
    } finally {
      setDownloading(false)
    }
  }

  // Esc 关闭
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      {/* 顶栏 */}
      <div
        className="flex shrink-0 items-center justify-between px-4 py-3 text-white md:px-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-base font-bold">
            论
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{upload.fileName}</p>
            <p className="truncate text-xs text-white/60">{upload.uploaderName || '匿名'} 分享</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {upload.fileUrl && (
            <button
              onClick={handleDownload}
              disabled={downloading}
              className="flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-ink transition hover:bg-gray-100 disabled:opacity-50"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              {downloading ? '校验中…' : '下载 .pptx'}
            </button>
          )}
          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white"
            aria-label="关闭"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      {/* 内容区：pptx 逐页预览 */}
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-2 pb-2"
        onClick={(e) => e.stopPropagation()}
      >
        {loading && (
          <div className="flex flex-col items-center gap-3 text-white">
            <span className="spinner h-8 w-8 rounded-full border-2 border-white/30 border-t-white" />
            <span className="text-sm text-white/70">正在加载 PPT…</span>
          </div>
        )}
        {error && !loading && (
          <div className="text-center text-white">
            <p className="text-lg font-semibold">{error}</p>
            <p className="mt-2 text-sm text-white/60">可下载原文件查看</p>
          </div>
        )}
        <div
          ref={containerRef}
          className="h-full w-full overflow-auto"
          style={{ visibility: loading || error ? 'hidden' : 'visible' }}
        />
      </div>
    </div>
  )
}
