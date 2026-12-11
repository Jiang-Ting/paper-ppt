import http.server
import os
import socketserver

PORT = int(os.environ.get("PORT", "3000"))
ROOT = os.path.dirname(os.path.abspath(__file__))


class SPAHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        # 只取 path 部分，去掉 query string
        path = self.path.split("?", 1)[0]
        # 如果请求的文件真实存在，直接返回
        full = os.path.join(ROOT, path.lstrip("/"))
        if path != "/" and os.path.isfile(full):
            return super().do_GET()
        # 否则回退到 index.html（SPA 路由）
        self.path = "/index.html"
        return super().do_GET()


class ReuseAddrTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


if __name__ == "__main__":
    with ReuseAddrTCPServer(("0.0.0.0", PORT), SPAHandler) as httpd:
        print(f"Serving SPA on 0.0.0.0:{PORT}")
        httpd.serve_forever()
