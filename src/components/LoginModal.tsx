import { useEffect, useRef, useState } from 'react'
import { sendEmailOtp, verifyEmailOtp, tryClaimMaster } from '../lib/auth'

interface LoginModalProps {
  onClose: () => void
  onLogin: (user: { name: string; email: string; role: 'master' | 'user' }) => void
}

// 验证码状态持久化 key：避免误关弹窗后 verificationId 丢失导致"请先发送验证码"
const STORAGE_KEY = 'paper-ppt:otp'

// 验证码有效期（毫秒）：上游验证码有效期为 10 分钟，
// 远长于"发送冷却"的 60 秒。关闭弹窗后只要验证码未过期，仍可继续输入完成登录。
const OTP_TTL_MS = 10 * 60 * 1000
// 发送冷却（毫秒）：与上游"1 分钟只能发 1 条"一致，用于倒计时显示
const RESEND_COOLDOWN_MS = 60 * 1000

interface OtpState {
  email: string
  verificationId: string
  isExistingUser: boolean
  sent: boolean
  sentAt: number // 发码时间戳
  expireAt: number // 验证码过期时间戳（sentAt + 10min）
}

function readOtpState(): OtpState | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as OtpState
    // 验证码过期（10 分钟）才清除，而不是 60 秒冷却结束就清
    if (Date.now() >= s.expireAt) {
      sessionStorage.removeItem(STORAGE_KEY)
      return null
    }
    return s
  } catch {
    return null
  }
}

function writeOtpState(s: OtpState) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s))
  } catch {
    /* ignore */
  }
}

function clearOtpState() {
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

export default function LoginModal({ onClose, onLogin }: LoginModalProps) {
  const initial = readOtpState()
  const [email, setEmail] = useState(initial?.email ?? '')
  const [code, setCode] = useState('')
  const [verificationId, setVerificationId] = useState(initial?.verificationId ?? '')
  const [isExistingUser, setIsExistingUser] = useState(initial?.isExistingUser ?? false)
  const [countdown, setCountdown] = useState(() => {
    if (!initial) return 0
    // 剩余冷却 = 60s - (now - sentAt)，冷却结束后允许重发，但验证码仍有效
    const remain = Math.ceil((initial.sentAt + RESEND_COOLDOWN_MS - Date.now()) / 1000)
    return remain > 0 ? remain : 0
  })
  const [sending, setSending] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(initial?.sent ?? false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
    }
  }, [])

  // 弹窗重开后若倒计时仍在进行，恢复倒计时
  useEffect(() => {
    if (countdown <= 0) return
    timerRef.current = window.setInterval(() => {
      setCountdown((n) => {
        if (n <= 1) {
          if (timerRef.current) window.clearInterval(timerRef.current)
          return 0
        }
        return n - 1
      })
    }, 1000)
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
    }
  }, [])

  const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)

  const handleSend = async () => {
    if (!isValidEmail(email)) {
      setError('请输入有效的邮箱地址')
      return
    }
    setError('')
    setSending(true)
    try {
      const res = await sendEmailOtp(email)
      if (res.error) {
        setError(res.error.message || '发送失败，请重试')
        return
      }
      setVerificationId(res.data.verificationId)
      setIsExistingUser(res.data.isExistingUser)
      setSent(true)
      setCountdown(60)
      writeOtpState({
        email,
        verificationId: res.data.verificationId,
        isExistingUser: res.data.isExistingUser,
        sent: true,
        sentAt: Date.now(),
        expireAt: Date.now() + OTP_TTL_MS,
      })
      if (timerRef.current) window.clearInterval(timerRef.current)
      timerRef.current = window.setInterval(() => {
        setCountdown((n) => {
          if (n <= 1) {
            if (timerRef.current) window.clearInterval(timerRef.current)
            return 0
          }
          return n - 1
        })
      }, 1000)
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败，请重试')
    } finally {
      setSending(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isValidEmail(email)) {
      setError('请输入有效的邮箱地址')
      return
    }
    if (!verificationId) {
      setError('请先发送验证码')
      return
    }
    if (!code.trim()) {
      setError('请输入验证码')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      const res = await verifyEmailOtp(email, verificationId, isExistingUser, code.trim())
      if (res.error) {
        setError(res.error.message || '验证码错误，请重试')
        return
      }
      // 登录后尝试认领 master 身份（服务端校验邮箱，非 master 邮箱会返回 false）
      const isMaster = await tryClaimMaster(email)
      const user = res.data?.user
      clearOtpState()
      onLogin({
        name: user?.name ?? email.split('@')[0],
        email: user?.email ?? email,
        role: isMaster ? 'master' : 'user',
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="card fade-up w-full max-w-md p-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-ink">注册 / 登录</h3>
            <p className="mt-1 text-sm text-muted">邮箱验证码登录，即可上传并分享论文 PPT</p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition hover:bg-gray-100 hover:text-ink"
            aria-label="关闭"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-ink">邮箱</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="input"
              autoComplete="email"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-ink">验证码</label>
            <div className="flex gap-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="6 位验证码"
                maxLength={6}
                className="input flex-1"
                inputMode="numeric"
              />
              <button
                type="button"
                onClick={handleSend}
                disabled={countdown > 0 || sending}
                className="shrink-0 rounded-xl border border-line bg-gray-50 px-3 text-sm font-medium text-ink-soft transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? '发送中…' : countdown > 0 ? `${countdown}s` : '发送验证码'}
              </button>
            </div>
          </div>

          {sent && (
            <p className="text-xs text-emerald-600">
              验证码已发送至 {email}，10 分钟内有效，请查收邮件
            </p>
          )}

          {error && <p className="text-xs text-red-500">{error}</p>}

          <button
            type="submit"
            disabled={!email.trim() || !code.trim() || submitting}
            className="btn-primary w-full py-2.5 text-sm disabled:opacity-50"
          >
            {submitting ? '登录中…' : '登录'}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-muted">
          登录信息由云服务统一管理，跨设备同步
        </p>
      </div>
    </div>
  )
}
