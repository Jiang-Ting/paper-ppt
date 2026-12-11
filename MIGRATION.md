# 项目迁移交接说明（搬往 OpenAI Codex）

> 本文档用于把项目从 WorkBuddy 迁移到 OpenAI Codex CLI 进行后续开发。
> 目标读者：接手此项目的 Codex 会话 / 开发者。

---

## 一、项目是什么

**论文 PPT 检索/分享平台** —— 用户上传论文信息 + 配套 PPT，其他登录用户可检索、预览、下载。

- 技术栈：**React 19 + TypeScript + Vite 8 + Tailwind CSS 4**
- 前端路由：react-router-dom 7
- PPT 预览：`@meshesha/pptxjs`（前端解析 PPTX 渲染）
- 后端：**继续使用 WorkBuddy 云服务**（不是本地后端）

## 二、目录结构

```
paper-ppt/
├── src/
│   ├── components/      # Header / Footer / LoginModal / PptViewer / SearchPanel
│   ├── pages/           # HomePage / UploadPage / EditPaperPage / PaperDetailPage / UserCenterPage
│   ├── lib/
│   │   ├── cloud.ts     # WorkBuddy 云服务 SDK 初始化（endpoint + publishableKey）
│   │   ├── auth.ts      # 邮箱 OTP 登录、角色解析
│   │   └── db.ts        # 数据库读写、云存储上传下载、RPC 调用
│   ├── types.ts         # 数据模型（Paper / PptUpload / User）
│   ├── App.tsx          # 路由
│   └── main.tsx
├── public/              # 静态资源（propose.pptx、ppt-slides 预览图等）
├── server.py            # 部署用的 SPA 静态服务器（python3 server.py）
├── vite.config.ts       # base: './'，便于任意路径部署
└── package.json
```

## 三、后端 / 云服务（重要）

**后端继续用 WorkBuddy 云服务，不需要在 Codex 里重新搭建。**

关键配置在 `src/lib/cloud.ts`：

```ts
const publicConfig = {
  endpoint: 'https://paper-ppt-hub.app.workbuddy.host',
  oauthRelayBaseUrl: 'https://www.workbuddy.cn/v2/as/genie-baas/oauth',
  publishableKey: 'wbpk_U5GZs0fZR9WqC1dr3ZRREQ_MC2KRmi3ev880gonCQG62wK0WpvFzoYP',
}
```

- `publishableKey` 是**公开密钥**（前端 SDK 里本就暴露给浏览器，非机密），无需隐藏。
- `endpoint` 必须与最终发布域名一致，否则会有 CORS/Origin 问题。
- 应用 ID：`wbapp_U5GZs0fZR9WqC1dr3ZRREQ`。

### 云服务提供的后端能力（都已在服务端配置好，代码直接调用）

| 能力 | 说明 | 代码位置 |
|---|---|---|
| 邮箱 OTP 登录 | `sendOtp` / `verifyOtp` | `src/lib/auth.ts` |
| 角色权限 | master / user，服务端判定，前端不可伪造 | `src/lib/auth.ts` + RPC `get_my_role` |
| 数据库 | `papers` / `uploads` / `app_users` 表 | `src/lib/db.ts` |
| 云存储 | PPT / PDF / 图片上传下载 | `src/lib/db.ts` |
| RPC | `update_paper` / `update_upload` 等（服务端校验 owner） | `src/lib/db.ts` |

> ⚠️ 如果要在 Codex 里跑通登录和数据功能，必须保持网络能访问上述 endpoint，且 `publishableKey` 不变。

## 四、本地开发

```bash
npm install
npm run dev        # 启动开发服务器（Vite，默认 5173）
npm run build      # tsc 类型检查 + vite 构建，产物在 dist/
npm run lint       # oxlint
```

## 五、部署

本项目用 `python3 server.py` 作为 SPA 静态服务器（处理前端路由回退）：

```bash
npm run build
# 把 dist/ 产物同步到静态目录后：
python3 server.py   # 监听 3000 端口（可用 PORT 环境变量覆盖）
```

原部署目录为 `paper-ppt-static/`（`index.html` + `assets/` + 静态资源 + `server.py`）。

## 六、存储路径权限模型（踩过的坑，务必知道）

云存储有两类路径，权限不同：

| 路径 | 读权限 | 写权限 |
|---|---|---|
| `users/<uid>/...`（`userPath`） | owner + admin | owner + admin |
| `shared/<uid>/...`（`sharedPath`） | 所有登录用户 | owner + admin（**但实测 end-user 写入不生效，勿用**） |
| `shared/_application/...` | 所有登录用户 | 仅 admin |

**重要教训（历史踩坑记录）：**

1. **PPT/PDF 统一用 `userPath`（`users/<uid>/`）**，不要用 `sharedPath`。
   - 原因：`shared/<uid>/` 的 end-user owner 写权限在当前存储服务端**实际不生效**，会导致普通用户上传失败（报"保存失败"）。
   - `userPath` 已验证可靠可写，且 `read=owner_and_admin`（上传者 + master 管理员都能读）。
   - 当前系统只有 master + 波比两个账号，master 是 admin，互相预览无问题。

2. **PPT 预览 "文件读取失败"** 的历史根因是文件路径指向旧 `users/` 私有路径 + 保存失败导致路径未更新。迁移后新上传会自动写新路径，问题自愈。

3. **`PptViewer.tsx` 曾加过"半透明深色背景自动改实心"逻辑**（`fixTranslucentDarkBackground`），因效果不佳已回退移除。当前版本是干净版本，PPTXjs 加载后直接渲染，无额外修正逻辑。

## 七、常见问题

- **预览空白 / 报错**：先让用户 `Ctrl+Shift+R` 强刷，或用无痕窗口。该平台的分享链接靠 sharecode 首次访问种 cookie 放行静态资源，缓存异常会导致新旧 chunk 混加载。
- **构建产物 chunk 文件名会变**（如 `index-XXXX.js`），每次部署需同步 `dist/assets/*` 和 `dist/index.html`。
- **部署后 "链接不完整"**：平台要求请求带 sharecode 或已种下的 cookie，属平台行为，非代码问题。

## 八、账号信息（仅作排查参考）

- master（网站所有者 / admin）：`1960631416@qq.com`，user_id `2127333465832558592`
- 波比（普通用户）：`3209113467@qq.com`，user_id `2127338574197030912`
