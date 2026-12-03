"""在同一 Wi-Fi 下通过 HTTPS 提供游戏网页（app 目录），证书放在站点目录之外。"""
import functools
import http.server
from pathlib import Path
import socket
import ssl

HERE = Path(__file__).resolve().parent
SITE = HERE.parents[1] / 'app'
PORT = 8443


def lan_ips():
    ips = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    return sorted(ip for ip in ips if not ip.startswith(('127.', '169.254.')))


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_request(self, code='-', size='-'):
        if str(code).startswith(('4', '5')):
            super().log_request(code, size)

    def end_headers(self):  # 网页改过之后，手机刷新一下就能拿到新的，不用清缓存
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()


def main():
    ips = lan_ips()
    cert, key = HERE / 'cert.pem', HERE / 'key.pem'
    if not (cert.is_file() and key.is_file()):
        addresses = ' '.join(ips) or '<电脑的局域网IPv4>'
        raise SystemExit(
            '手机服务需要本机的 HTTPS 证书。请在 tools/mobile 目录运行：\n'
            f'  mkcert -cert-file cert.pem -key-file key.pem {addresses}\n'
            '首次使用请按 README 的「在手机上调试本地代码」设置手机信任，再启动此服务。'
        )
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert, key)
    handler = functools.partial(Handler, directory=SITE)
    with http.server.ThreadingHTTPServer(('0.0.0.0', PORT), handler) as httpd:
        httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
        print('手机和电脑连同一个 Wi-Fi 后，用浏览器打开对应的网址：')
        for ip in ips or ['<电脑的局域网IPv4>']:
            print(f'  https://{ip}:{PORT}/')
        print('页面打开后即可触摸试玩，点击「打开摄像头」可切换到手势模式。')
        print('按 Ctrl+C 或关闭窗口可停止服务。', flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    try:
        main()
    except OSError as error:
        raise SystemExit(f'手机服务启动失败：{error}') from None
