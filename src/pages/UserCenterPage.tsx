import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Paper, User } from '../types'
import { getDownloadLogs, getPapers, getUploads, getMyPapers, getMyUploads, listAppUsers, upsertAppUser, resolveFigureUrl, type AppUser, type DownloadLog } from '../lib/db'

interface UserCenterPageProps {
  user: User | null
  credits: number | null
  onUpdateNickname: (name: string) => Promise<{ name: string; role: string }>
}

export default function UserCenterPage({ user, credits, onUpdateNickname }: UserCenterPageProps) {
  const [logs, setLogs] = useState<DownloadLog[]>([])
  const [loading, setLoading] = useState(true)
  const [myPapers, setMyPapers] = useState(0)
  const [myUploads, setMyUploads] = useState(0)
  const [totalPapers, setTotalPapers] = useState(0)
  const [totalUploads, setTotalUploads] = useState(0)
  const [appUsers, setAppUsers] = useState<AppUser[]>([])
  const [myPaperList, setMyPaperList] = useState<Paper[]>([])

  // 昵称编辑状态
  const [editingName, setEditingName] = useState(false)
  const [nameInput, setNameInput] = useState('')
  const [nameSaving, setNameSaving] = useState(false)
  const [nameError, setNameError] = useState('')

  const startEditName = () => {
    setNameInput(user?.name ?? '')
    setNameError('')
    setEditingName(true)
  }

  const saveName = async () => {
    const v = nameInput.trim()
    if (!v) {
      setNameError('昵称不能为空')
      return
    }
    if (v.length > 30) {
      setNameError('昵称不能超过 30 个字符')
      return
    }
    setNameSaving(true)
    setNameError('')
    try {
      await onUpdateNickname(v)
      setEditingName(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : '保存失败'
      setNameError(msg.includes('already taken') || msg.includes('唯一') ? '该昵称已被占用，请换一个' : msg)
    } finally {
      setNameSaving(false)
    }
  }

  useEffect(() => {
    ;(async () => {
      setLoading(true)
      try {
        if (user) {
          // 记录当前登录用户（幂等，刷新 last_seen）
          upsertAppUser(user.name).catch(() => {})
          const [logData, papers, uploads, myPapersList, myUploadsList] = await Promise.all([
            getDownloadLogs(),
            getPapers(),
            getUploads(),
            getMyPapers(),
            getMyUploads(),
          ])
          setLogs(logData)
          // 私有存储路径 → 动态签名 URL（缩略图展示用）
          const resolvedMyPapers = await Promise.all(
            myPapersList.map(async (p) =>
              p.mainFigureUrl
                ? { ...p, mainFigureUrl: (await resolveFigureUrl(p.mainFigureUrl)) || p.mainFigureUrl }
                : p
            )
          )
          setMyPaperList(resolvedMyPapers)
          // 统计我的内容：与「我的分享」列表对齐，统一按 owner_id 归属计算
          const isMaster = user.role === 'master'
          setMyPapers(myPapersList.length)
          setMyUploads(myUploadsList.length)
          setTotalPapers(papers.length)
          setTotalUploads(uploads.length)
          // master 加载用户列表
          if (isMaster) {
            const users = await listAppUsers()
            setAppUsers(users)
          }
        }
      } catch (err) {
        console.error('加载用户中心失败', err)
      } finally {
        setLoading(false)
      }
    })()
  }, [user])

  if (!user) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-16 text-center md:px-6">
        <div className="card flex flex-col items-center justify-center py-20">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gray-100 text-gray-400">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </div>
          <h2 className="mt-4 text-lg font-bold text-ink">请先登录</h2>
          <p className="mt-1.5 text-sm text-muted">登录后即可查看个人中心</p>
        </div>
      </div>
    )
  }

  const isMaster = user.role === 'master'

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 md:px-6">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-ink">个人中心</h1>
        <p className="mt-1 text-sm text-muted">查看你的账户信息、下载额度和下载记录</p>
      </div>

      {/* 个人信息卡片 */}
      <div className="card fade-up overflow-hidden">
        <div className="flex items-center gap-4 border-b border-line bg-gradient-to-r from-blue-50 to-indigo-50 px-6 py-6">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-2xl font-bold text-white shadow-sm">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              {editingName ? (
                <div className="flex items-center gap-2">
                  <input
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={30}
                    autoFocus
                    className="input h-9 w-48"
                    placeholder="输入新昵称"
                  />
                  <button
                    onClick={saveName}
                    disabled={nameSaving}
                    className="btn-primary flex items-center gap-1 px-3 py-1.5 text-xs disabled:opacity-50"
                  >
                    {nameSaving ? '保存中…' : '保存'}
                  </button>
                  <button
                    onClick={() => { setEditingName(false); setNameError('') }}
                    className="btn-ghost px-2.5 py-1.5 text-xs"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <>
                  <h2 className="text-lg font-bold text-ink">{user.name}</h2>
                  <button
                    onClick={startEditName}
                    title="修改昵称"
                    className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted transition hover:bg-gray-100 hover:text-primary"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z" />
                    </svg>
                    修改昵称
                  </button>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    isMaster ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'
                  }`}>
                    {isMaster ? 'master · 网站所有者' : '普通用户'}
                  </span>
                </>
              )}
            </div>
            {nameError && <p className="mt-1 text-xs text-red-500">{nameError}</p>}
            {editingName && (
              <p className="mt-1 text-xs text-muted">昵称全局唯一，最多 30 字符</p>
            )}
            <p className="mt-1 text-sm text-muted">{user.email ?? '未绑定邮箱'}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted">下载额度</p>
            <p className="mt-1 text-3xl font-bold text-orange-500">
              {isMaster ? '∞' : (credits ?? 0)}
            </p>
            {!isMaster && (
              <Link to="/upload" className="mt-1 inline-block text-xs text-primary hover:underline">
                上传 PPT 赚额度 →
              </Link>
            )}
          </div>
        </div>

        {/* 统计 */}
        <div className="grid grid-cols-2 gap-px bg-line md:grid-cols-4">
          <StatCard label="我分享的论文" value={myPapers} />
          <StatCard label="我上传的 PPT" value={myUploads} />
          <StatCard label="下载记录" value={logs.length} />
          <StatCard label="下载额度" value={isMaster ? '∞' : String(credits ?? 0)} />
        </div>
      </div>

      {/* 我的分享列表（含编辑入口） */}
      <div className="card fade-up mt-6 overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-6 py-4">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-primary">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <h3 className="text-base font-bold text-ink">我的分享</h3>
          <span className="ml-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-muted">
            {myPaperList.length} 篇
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <span className="spinner h-7 w-7 rounded-full border-2 border-primary/30 border-t-primary" />
          </div>
        ) : myPaperList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-sm text-muted">你还没有分享过论文</p>
            <Link to="/upload" className="mt-3 text-sm text-primary hover:underline">
              去分享第一篇 PPT →
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {myPaperList.map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-6 py-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100">
                  {p.mainFigureUrl ? (
                    <img src={p.mainFigureUrl} alt="" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none' }} />
                  ) : (
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{p.title}</p>
                  <p className="text-xs text-muted">
                    {p.domain} · {new Date(p.createdAt).toLocaleDateString('zh-CN')}
                  </p>
                </div>
                <Link
                  to={`/paper/${p.id}`}
                  className="btn-ghost shrink-0 px-3 py-1.5 text-xs"
                >
                  查看
                </Link>
                <Link
                  to={`/edit/${p.id}`}
                  className="btn-primary shrink-0 flex items-center gap-1 px-3 py-1.5 text-xs"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z" />
                  </svg>
                  编辑
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* master 专属：全站管理视图 */}
      {isMaster && (
        <div className="card fade-up mt-6 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-6 py-4">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-500">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            <h3 className="text-base font-bold text-ink">全站管理（master 专属）</h3>
          </div>
          <div className="grid grid-cols-2 gap-4 px-6 py-5 md:grid-cols-4">
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs text-muted">全站论文总数</p>
              <p className="mt-1 text-2xl font-bold text-ink">{totalPapers}</p>
            </div>
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs text-muted">全站 PPT 总数</p>
              <p className="mt-1 text-2xl font-bold text-ink">{totalUploads}</p>
            </div>
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs text-muted">总下载次数</p>
              <p className="mt-1 text-2xl font-bold text-ink">{logs.length}</p>
            </div>
            <div className="rounded-xl bg-gray-50 p-4">
              <p className="text-xs text-muted">权限</p>
              <p className="mt-1 text-sm font-semibold text-amber-600">最高权限</p>
            </div>
          </div>
        </div>
      )}

      {/* 用户列表（master 专属） */}
      {isMaster && (
        <div className="card fade-up mt-6 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-6 py-4">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-500">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
            <h3 className="text-base font-bold text-ink">注册用户列表</h3>
            <span className="ml-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-muted">
              {appUsers.length} 人
            </span>
          </div>

          {appUsers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm text-muted">暂无用户记录</p>
              <p className="mt-1 text-xs text-muted">用户登录后会自动出现在这里</p>
            </div>
          ) : (
            <div className="divide-y divide-line">
              <div className="grid grid-cols-[1fr_auto_auto] gap-4 bg-gray-50 px-6 py-2.5 text-xs font-medium text-muted md:grid-cols-[1.2fr_1fr_auto_auto]">
                <span>昵称 / 邮箱</span>
                <span className="hidden md:block">角色</span>
                <span>首次登录</span>
                <span>最近登录</span>
              </div>
              {appUsers.map((u) => (
                <div
                  key={u.user_id}
                  className="grid grid-cols-[1fr_auto_auto] items-center gap-4 px-6 py-3.5 md:grid-cols-[1.2fr_1fr_auto_auto]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-xs font-semibold text-white">
                        {(u.name || u.email || '?').slice(0, 1).toUpperCase()}
                      </span>
                      <span className="truncate text-sm font-medium text-ink">
                        {u.name || '未命名'}
                      </span>
                      {u.role === 'master' && (
                        <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                          master
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate pl-10 text-xs text-muted">{u.email || '—'}</p>
                  </div>
                  <span className="hidden text-sm text-muted md:block">
                    {u.role === 'master' ? '网站所有者' : '普通用户'}
                  </span>
                  <span className="text-xs text-muted">
                    {u.first_seen_at ? new Date(u.first_seen_at).toLocaleString('zh-CN') : '—'}
                  </span>
                  <span className="text-xs text-muted">
                    {u.last_seen_at ? new Date(u.last_seen_at).toLocaleString('zh-CN') : '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 下载记录 */}
      <div className="card fade-up mt-6 overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-6 py-4">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-primary">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <h3 className="text-base font-bold text-ink">{isMaster ? '全站下载记录' : '我的下载记录'}</h3>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <span className="spinner h-7 w-7 rounded-full border-2 border-primary/30 border-t-primary" />
          </div>
        ) : logs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <p className="text-sm text-muted">暂无下载记录</p>
            <Link to="/" className="mt-3 text-sm text-primary hover:underline">
              去浏览论文 PPT →
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {logs.map((log) => (
              <div key={log.id} className="flex items-center gap-3 px-6 py-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{log.fileName || '未知文件'}</p>
                  <p className="text-xs text-muted">
                    {isMaster ? `下载者 ID: ${log.downloaderId}` : '你下载的文件'}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-muted">
                  {new Date(log.createdAt).toLocaleString('zh-CN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="bg-white px-6 py-5 text-center">
      <p className="text-2xl font-bold text-ink">{value}</p>
      <p className="mt-1 text-xs text-muted">{label}</p>
    </div>
  )
}
