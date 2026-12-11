import type { User } from '../types'
import { cloud } from './cloud'
import { getMyRole, claimMaster } from './db'

// ===== 云服务认证 =====
// 邮箱 OTP 登录，session 由 cloud.auth 管理
// 角色（master/user）由服务端 get_my_role() 判断，前端无法伪造

// 从 session 还原当前用户（含服务端角色）
export async function getCurrentUser(): Promise<User | null> {
  const { data: session } = await cloud.auth.getSession()
  if (!session?.user) return null
  const email = session.user.email ?? undefined
  const role = await resolveRole(email)
  return {
    name: session.user.name ?? (email ?? '用户'),
    email,
    role,
    isAdmin: role === 'master',
  }
}

// 解析用户角色：优先服务端判断
async function resolveRole(_email?: string): Promise<'master' | 'user'> {
  try {
    const role = await getMyRole()
    if (role === 'master') return 'master'
    return 'user'
  } catch (err) {
    console.error('获取角色失败', err)
    return 'user'
  }
}

// 发送邮箱验证码（OTP）
export async function sendEmailOtp(email: string) {
  return cloud.auth.sendOtp({ email })
}

// 验证验证码并登录
export async function verifyEmailOtp(
  email: string,
  verificationId: string,
  isExistingUser: boolean,
  token: string,
) {
  return cloud.auth.verifyOtp({
    email,
    verificationId,
    isExistingUser,
    token,
  })
}

// 登录后尝试认领 master 身份（仅当邮箱匹配 master 邮箱时生效，服务端校验）
export async function tryClaimMaster(email: string): Promise<boolean> {
  try {
    return await claimMaster(email)
  } catch (err) {
    console.error('认领 master 失败', err)
    return false
  }
}

// 退出登录
export async function logout() {
  await cloud.auth.signOut()
}
