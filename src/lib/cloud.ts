import { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk'

// 云服务 publicConfig（来自 workbuddy_cloud_service 激活结果）
// endpoint 与发布域名一致，保证 Origin 匹配
const publicConfig = {
  endpoint: 'https://paper-ppt-hub.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_U5GZs0fZR9WqC1dr3ZRREQ_MC2KRmi3ev880gonCQG62wK0WpvFzoYP',
}

export const cloud = createWorkBuddyCloud({
  endpoint: publicConfig.endpoint,
  oauthRelayBaseUrl: publicConfig.oauthRelayBaseUrl,
  publishableKey: publicConfig.publishableKey,
})
