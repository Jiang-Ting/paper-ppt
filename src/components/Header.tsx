import { Link, useLocation } from 'react-router-dom'
import type { User } from '../types'

interface HeaderProps {
  user: User | null
  credits: number | null
  onLogin: () => void
  onLogout: () => void
}

export default function Header({ user, credits, onLogin, onLogout }: HeaderProps) {
  const location = useLocation()

  const navItems = [
    { to: '/', label: '论文展示' },
    { to: '/upload', label: '分享 PPT' },
    // 登录后显示用户中心
    ...(user ? [{ to: '/me', label: '用户中心' }] : []),
  ]

  const isActive = (to: string) => {
    if (to === '/') return location.pathname === '/'
    return location.pathname.startsWith(to)
  }

  return (
    <header className="sticky top-0 z-50 border-b border-line/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1280px] items-center gap-6 px-4 py-3 md:px-6">
        {/* Logo */}
        <Link to="/" className="flex shrink-0 items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-base font-bold text-white shadow-sm">
            论
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-base font-bold text-ink">论文PPT</span>
            <span className="hidden text-[11px] text-muted sm:block">论文 PPT 检索与分享</span>
          </span>
        </Link>

        {/* 导航 */}
        <nav className="hidden items-center gap-1 md:flex">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`rounded-lg px-3.5 py-2 text-sm transition ${
                isActive(item.to)
                  ? 'bg-primary-soft font-semibold text-primary'
                  : 'text-muted hover:bg-gray-100 hover:text-ink'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          {user ? (
            <div className="flex items-center gap-3">
              {credits !== null && (
                <Link
                  to="/upload"
                  title="上传 1 份 PPT 可赚 1 次下载额度"
                  className="hidden items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-medium text-orange-600 transition hover:bg-orange-100 sm:flex"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  下载额度 {credits}
                </Link>
              )}
              <Link
                to="/me"
                className="flex items-center gap-2.5 rounded-full border border-line bg-white py-1 pl-1 pr-3 transition hover:border-primary/40 hover:bg-gray-50"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-sm font-semibold text-white">
                  {user.name.slice(0, 1)}
                </span>
                <span className="hidden text-sm font-medium text-ink sm:block">{user.name}</span>
                {user.role === 'master' && (
                  <span className="hidden rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700 sm:block">
                    master
                  </span>
                )}
              </Link>
              <button
                onClick={onLogout}
                className="text-sm text-muted transition hover:text-ink"
              >
                退出
              </button>
            </div>
          ) : (
            <button onClick={onLogin} className="btn-primary px-4 py-2 text-sm">
              登录 / 注册
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
