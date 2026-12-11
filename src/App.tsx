import { useEffect, useState } from 'react'
import { Routes, Route, useNavigate } from 'react-router-dom'
import type { Paper, PptUpload, User } from './types'
import Header from './components/Header'
import Footer from './components/Footer'
import LoginModal from './components/LoginModal'
import HomePage from './pages/HomePage'
import UploadPage from './pages/UploadPage'
import PaperDetailPage from './pages/PaperDetailPage'
import UserCenterPage from './pages/UserCenterPage'
import EditPaperPage from './pages/EditPaperPage'
import { addPaper, addUpload, getCredits, upsertAppUser, getMyProfile, setNickname } from './lib/db'
import { logout } from './lib/auth'

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [credits, setCredits] = useState<number | null>(null)
  const [showLogin, setShowLogin] = useState(false)
  const navigate = useNavigate()

  // 拉取当前用户下载额度（首次调用会自动初始化新用户 2 个初始额度）
  const refreshCredits = async () => {
    try {
      const bal = await getCredits()
      setCredits(bal)
    } catch (err) {
      console.error('获取下载额度失败', err)
    }
  }

  // 默认不自动恢复登录状态：每次进入页面都从"未登录"开始，
  // 用户主动点击"登录/注册"完成验证码登录后才显示已登录。
  useEffect(() => {
    // 刻意不调用 getCurrentUser()：不自动展示持久化的登录态。
    // 用户刷新页面后始终显示为"未登录"，需主动登录。
  }, [])

  const handleUploaded = async (paper: Paper, upload: PptUpload) => {
    await addPaper(paper)
    await addUpload(upload)
    // 上传后刷新额度（+1）
    refreshCredits()
  }

  const handleLogin = async (u: { name: string; email: string; role: 'master' | 'user' }) => {
    setShowLogin(false)
    // 记录/更新登录用户（服务端按 auth.uid() 写入 app_users）
    upsertAppUser(u.name).catch((err) => console.error('记录登录用户失败', err))
    // 从服务端读取真实个人资料（昵称/角色）
    try {
      const profile = await getMyProfile()
      const realName = profile.name && profile.name !== profile.email ? profile.name : (u.name || profile.email)
      setUser({
        name: realName,
        email: profile.email || u.email,
        role: profile.role === 'master' ? 'master' : 'user',
        isAdmin: profile.role === 'master',
      })
    } catch {
      setUser({ name: u.name, email: u.email, role: u.role, isAdmin: u.role === 'master' })
    }
    refreshCredits()
  }

  // 更新昵称（服务端校验唯一性）
  const handleUpdateNickname = async (name: string) => {
    const res = await setNickname(name)
    setUser((prev) =>
      prev ? { ...prev, name: res.name, role: res.role === 'master' ? 'master' : 'user', isAdmin: res.role === 'master' } : prev,
    )
    return res
  }

  const handleLogout = async () => {
    await logout()
    setUser(null)
    setCredits(null)
    // 退出后返回首页
    navigate('/')
  }

  return (
    <div className="min-h-screen bg-bg">
      <Header
        user={user}
        credits={credits}
        onLogin={() => setShowLogin(true)}
        onLogout={handleLogout}
      />

      <main className="pb-10">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/upload"
            element={
              <UploadPage
                user={user}
                onUploaded={handleUploaded}
                onRequireLogin={() => setShowLogin(true)}
              />
            }
          />
          <Route
            path="/paper/:id"
            element={<PaperDetailPage user={user} />}
          />
          <Route
            path="/me"
            element={<UserCenterPage user={user} credits={credits} onUpdateNickname={handleUpdateNickname} />}
          />
          <Route
            path="/edit/:id"
            element={<EditPaperPage user={user} />}
          />
        </Routes>
      </main>

      <Footer />

      {showLogin && <LoginModal onClose={() => setShowLogin(false)} onLogin={handleLogin} />}
    </div>
  )
}
