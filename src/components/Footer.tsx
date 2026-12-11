export default function Footer() {
  return (
    <footer className="mt-10 border-t border-line bg-white">
      <div className="mx-auto max-w-[1280px] px-4 py-10 md:px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-sm font-bold text-white">
              论
            </span>
            <span className="text-base font-bold text-ink">论文PPT</span>
          </div>
          <p className="max-w-md text-sm text-muted">
            一个面向硕博研究生的论文 PPT 检索与分享社区，让每一篇论文都有人讲给你听
          </p>
          <p className="text-xs text-muted/70">
            © 2026 论文PPT · 本地演示版
          </p>
        </div>
      </div>
    </footer>
  )
}
