"""Serve Coral Builder locally, including Google Docs exports without browser CORS."""
import argparse
import json
import re
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, build_opener

LIMIT = 25 * 1024 * 1024
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def export_url(data):
    if not isinstance(data, dict):
        raise ValueError("Нужна ссылка на документ Google Docs.")
    fields = {"id": r"[A-Za-z0-9_-]{1,160}", "tab": r"[A-Za-z0-9._-]{1,80}",
              "resourcekey": r"[A-Za-z0-9_-]{1,160}"}
    for key, pattern in fields.items():
        value = data.get(key)
        if (key == "id" or value is not None) and (not isinstance(value, str) or not re.fullmatch(pattern, value)):
            raise ValueError("Не удалось распознать ссылку Google Docs.")
    query = {"format": "docx"}
    query.update({key: data[key] for key in ("tab", "resourcekey") if data.get(key)})
    return f"https://docs.google.com/document/d/{data['id']}/export?{urlencode(query)}"


class GoogleRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        url = urlsplit(newurl)
        host = url.hostname or ""
        if url.scheme != "https" or (host != "docs.google.com" and not host.endswith(".googleusercontent.com")):
            raise HTTPError(req.full_url, 403, "Restricted document", headers, fp)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class BuilderHandler(SimpleHTTPRequestHandler):
    def reply(self, status, content_type, body):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def error_message(self, status, text):
        self.reply(status, "application/json; charset=utf-8", json.dumps({"error": text}).encode())

    def do_POST(self):
        if self.path != "/api/google-docs":
            return self.send_error(404)
        port = self.server.server_port
        if self.headers.get("Origin") != f"http://127.0.0.1:{port}":
            return self.error_message(403, f"Откройте сборщик по адресу http://127.0.0.1:{port}.")
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 2048 or self.headers.get_content_type() != "application/json":
                raise ValueError("Нужна ссылка на документ Google Docs.")
            url = export_url(json.loads(self.rfile.read(size)))
        except ValueError as err:
            return self.error_message(400, str(err))
        try:
            with build_opener(GoogleRedirects()).open(url, timeout=20) as response:
                body = response.read(LIMIT + 1)
        except HTTPError as err:
            if err.code in (401, 403, 404):
                return self.error_message(403, "Google не разрешил скачать документ по ссылке. Для закрытого документа скачайте DOCX в Google Docs и загрузите файл сюда.")
            return self.error_message(502, f"Google Docs не ответил на запрос экспорта (код {err.code}). Попробуйте позже или загрузите DOCX.")
        except (URLError, TimeoutError, OSError):
            return self.error_message(502, "Не удалось связаться с Google Docs. Проверьте подключение или загрузите DOCX.")
        if len(body) > LIMIT:
            return self.error_message(413, "Документ больше 25 МБ. Скачайте его в Google Docs и загрузите DOCX.")
        if not body.startswith(b"PK\x03\x04"):
            return self.error_message(403, "Google Docs не вернул DOCX. Если документ закрытый, скачайте и загрузите файл.")
        self.reply(200, DOCX, body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8766)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    with ThreadingHTTPServer(("127.0.0.1", args.port), partial(BuilderHandler, directory=root)) as server:
        address = f"http://127.0.0.1:{server.server_port}/"
        print(f"Coral Builder: {address}", flush=True)
        if args.open:
            webbrowser.open(address)
        server.serve_forever()
