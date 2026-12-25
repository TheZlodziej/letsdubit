//! The web app on a local server (DUB-31): files from a folder over self-signed https (rustls, rcgen),
//! on the same port as the relay. A connection is sorted by its first bytes: TLS or plain, then a
//! WebSocket upgrade (handed to the relay) or a page request (answered here).

use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, PrivateKeyDer};
use std::io;
use std::path::{Path, PathBuf};
use std::pin::Pin;
use std::sync::Arc;
use std::task::{Context, Poll};
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, ReadBuf};
use tokio::net::TcpStream;
use tokio_rustls::server::TlsStream;
use tokio_rustls::TlsAcceptor;

/// What a local server serves besides the relay: the web app's built files, and its certificate.
pub struct Site {
    pub dir: PathBuf,
    pub cert_pem: String,
    pub key_pem: String,
}

/// A self-signed certificate (PEM) and its key for these host names and addresses.
pub fn self_signed(names: Vec<String>) -> io::Result<(String, String)> {
    let made = rcgen::generate_simple_self_signed(names).map_err(io::Error::other)?;
    Ok((made.cert.pem(), made.signing_key.serialize_pem()))
}

/// ring: no post-quantum key exchange, which a self-signed certificate on a home network doesn't need
/// (the desktop's own wss:// client uses ring too).
#[allow(deprecated)]
fn provider() -> rustls::crypto::CryptoProvider {
    rustls::crypto::ring::default_provider()
}

/// How long a connection may take to say what it wants.
const SORT_LIMIT: Duration = Duration::from_secs(10);
/// The most a request's head may be.
const HEAD_LIMIT: usize = 16 * 1024;

/// https with this certificate and key (PEM).
fn tls(cert_pem: &str, key_pem: &str) -> io::Result<rustls::ServerConfig> {
    let certs = CertificateDer::pem_slice_iter(cert_pem.as_bytes()).collect::<Result<Vec<_>, _>>().map_err(io::Error::other)?;
    let key = PrivateKeyDer::from_pem_slice(key_pem.as_bytes()).map_err(io::Error::other)?;
    rustls::ServerConfig::builder_with_provider(Arc::new(provider()))
        .with_safe_default_protocol_versions()
        .map_err(io::Error::other)?
        .with_no_client_auth()
        .with_single_cert(certs, key)
        .map_err(io::Error::other)
}

/// Whether a site can use this certificate and key (PEM): both are whole and belong together (DUB-145).
pub fn usable(cert_pem: &str, key_pem: &str) -> bool {
    tls(cert_pem, key_pem).is_ok()
}

pub(crate) struct Served {
    dir: PathBuf,
    tls: TlsAcceptor,
}

impl Served {
    pub(crate) fn new(site: Site) -> io::Result<Self> {
        Ok(Self { dir: site.dir, tls: TlsAcceptor::from(Arc::new(tls(&site.cert_pem, &site.key_pem)?)) })
    }

    /// A WebSocket connection to hand to the relay, or `None` once a page request was answered.
    pub(crate) async fn sort(&self, tcp: TcpStream) -> Option<Io> {
        tokio::time::timeout(SORT_LIMIT, self.sort_now(tcp)).await.ok().flatten()
    }

    async fn sort_now(&self, tcp: TcpStream) -> Option<Io> {
        let mut first = [0u8; 1];
        if tcp.peek(&mut first).await.ok()? == 0 {
            return None;
        }
        // 0x16 starts a TLS handshake.
        let inner = if first[0] == 0x16 { Inner::Tls(Box::new(self.tls.accept(tcp).await.ok()?)) } else { Inner::Plain(tcp) };
        let mut io = Io { head: Vec::new(), pos: 0, inner };
        let head = read_head(&mut io).await.ok()?;
        if is_upgrade(&head) {
            return Some(Io { head, pos: 0, inner: io.inner });
        }
        let answer = if matches!(io.inner, Inner::Tls(_)) { answer(&self.dir, &head) } else { to_https(&head) };
        let _ = io.write_all(&answer).await;
        let _ = io.shutdown().await;
        None
    }
}

async fn read_head(io: &mut Io) -> io::Result<Vec<u8>> {
    let mut head = Vec::new();
    let mut buf = [0u8; 2048];
    while !head.windows(4).any(|w| w == b"\r\n\r\n") {
        let n = io.read(&mut buf).await?;
        if n == 0 || head.len() + n > HEAD_LIMIT {
            return Err(io::ErrorKind::InvalidData.into());
        }
        head.extend_from_slice(&buf[..n]);
    }
    Ok(head)
}

fn is_upgrade(head: &[u8]) -> bool {
    String::from_utf8_lossy(head).to_ascii_lowercase().lines().any(|l| l.starts_with("upgrade:") && l.contains("websocket"))
}

/// The request's method and target ("GET", "/j/KXR-428?x=1").
fn request_line(head: &[u8]) -> Option<(String, String)> {
    let text = String::from_utf8_lossy(head);
    let mut parts = text.lines().next()?.split(' ');
    Some((parts.next()?.to_string(), parts.next()?.to_string()))
}

fn header(head: &[u8], name: &str) -> Option<String> {
    let text = String::from_utf8_lossy(head);
    text.lines().find_map(|l| {
        let (k, v) = l.split_once(':')?;
        k.trim().eq_ignore_ascii_case(name).then(|| v.trim().to_string())
    })
}

fn response(status: &str, kind: &str, body: &[u8], extra: &str) -> Vec<u8> {
    let mut out = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n{extra}\r\n",
        body.len()
    )
    .into_bytes();
    out.extend_from_slice(body);
    out
}

/// Plain http goes to the same address over https.
fn to_https(head: &[u8]) -> Vec<u8> {
    match (request_line(head), header(head, "host")) {
        (Some((_, target)), Some(host)) if target.starts_with('/') => {
            response("301 Moved Permanently", "text/plain", b"", &format!("Location: https://{host}{target}\r\n"))
        }
        _ => response("400 Bad Request", "text/plain", b"Bad request", ""),
    }
}

fn kind_of(path: &Path) -> &'static str {
    match path.extension().and_then(|e| e.to_str()).unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript",
        "css" => "text/css",
        "wasm" => "application/wasm",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "ico" => "image/x-icon",
        "json" => "application/json",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    }
}

/// A page request: the file asked for, else the app itself (its own pages, like /j/KXR-428).
fn answer(dir: &Path, head: &[u8]) -> Vec<u8> {
    let not_found = || response("404 Not Found", "text/plain", b"Not found", "");
    let Some((method, target)) = request_line(head) else { return response("400 Bad Request", "text/plain", b"Bad request", "") };
    if method != "GET" && method != "HEAD" {
        return response("405 Method Not Allowed", "text/plain", b"", "Allow: GET, HEAD\r\n");
    }
    let path = target.split(['?', '#']).next().unwrap_or("/");
    let parts: Vec<&str> = path.split('/').filter(|p| !p.is_empty()).collect();
    if parts.iter().any(|p| *p == ".." || *p == "." || p.contains(['\\', ':'])) {
        return not_found();
    }
    let asked = parts.iter().fold(dir.to_path_buf(), |p, part| p.join(part));
    let file = if asked.is_file() {
        asked
    } else if parts.last().is_some_and(|p| p.contains('.')) {
        return not_found();
    } else {
        dir.join("index.html")
    };
    match std::fs::read(&file) {
        Ok(body) => {
            let body = if method == "HEAD" { Vec::new() } else { body };
            response("200 OK", kind_of(&file), &body, "")
        }
        Err(_) => not_found(),
    }
}

pub(crate) enum Inner {
    Plain(TcpStream),
    Tls(Box<TlsStream<TcpStream>>),
}

/// A client's stream, plain or TLS, giving back first the bytes already read while sorting it.
pub struct Io {
    head: Vec<u8>,
    pos: usize,
    inner: Inner,
}

impl Io {
    pub(crate) fn plain(tcp: TcpStream) -> Self {
        Self { head: Vec::new(), pos: 0, inner: Inner::Plain(tcp) }
    }
}

impl AsyncRead for Io {
    fn poll_read(self: Pin<&mut Self>, cx: &mut Context<'_>, buf: &mut ReadBuf<'_>) -> Poll<io::Result<()>> {
        let me = self.get_mut();
        if me.pos < me.head.len() {
            let n = (me.head.len() - me.pos).min(buf.remaining());
            buf.put_slice(&me.head[me.pos..me.pos + n]);
            me.pos += n;
            return Poll::Ready(Ok(()));
        }
        match &mut me.inner {
            Inner::Plain(s) => Pin::new(s).poll_read(cx, buf),
            Inner::Tls(s) => Pin::new(s.as_mut()).poll_read(cx, buf),
        }
    }
}

impl AsyncWrite for Io {
    fn poll_write(self: Pin<&mut Self>, cx: &mut Context<'_>, buf: &[u8]) -> Poll<io::Result<usize>> {
        match &mut self.get_mut().inner {
            Inner::Plain(s) => Pin::new(s).poll_write(cx, buf),
            Inner::Tls(s) => Pin::new(s.as_mut()).poll_write(cx, buf),
        }
    }
    fn poll_flush(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        match &mut self.get_mut().inner {
            Inner::Plain(s) => Pin::new(s).poll_flush(cx),
            Inner::Tls(s) => Pin::new(s.as_mut()).poll_flush(cx),
        }
    }
    fn poll_shutdown(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        match &mut self.get_mut().inner {
            Inner::Plain(s) => Pin::new(s).poll_shutdown(cx),
            Inner::Tls(s) => Pin::new(s.as_mut()).poll_shutdown(cx),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_websocket_upgrade_is_one() {
        assert!(is_upgrade(b"GET /relay HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n"));
        assert!(!is_upgrade(b"GET / HTTP/1.1\r\nHost: x\r\n\r\n"));
    }

    #[test]
    fn plain_http_without_a_host_is_refused() {
        assert!(to_https(b"GET / HTTP/1.1\r\n\r\n").starts_with(b"HTTP/1.1 400"));
    }
}
