//! Connects to the relay over WebSocket and speaks protocol frames.
//!
//! Keepalive: the sender says "ping" every 10 s (the relay answers "pong"),
//! and the receiver gives up after 30 s without hearing anything, so a dead
//! network shows up as a lost connection instead of silence.

use letsdubit_core::ports::{FrameReceiver, FrameSender, RelayConnector};
use letsdubit_protocol::{ClientFrame, RelayFrame, MAX_FRAME};
use futures_util::stream::{SplitSink, SplitStream};
use futures_util::{SinkExt, StreamExt};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::crypto::{ring, verify_tls12_signature, verify_tls13_signature, WebPkiSupportedAlgorithms};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{ClientConfig, DigitallySignedStruct, SignatureScheme};
use std::io;
use std::sync::Arc;
use std::time::Duration;
use tokio::net::TcpStream;
use tokio::sync::Mutex;
use tokio::task::JoinHandle;
use tokio_rustls::TlsConnector;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{client_async_with_config, connect_async_with_config, MaybeTlsStream, WebSocketStream};

pub const PING_EVERY: Duration = Duration::from_secs(10);
pub const SILENCE_LIMIT: Duration = Duration::from_secs(30);

type Ws = WebSocketStream<MaybeTlsStream<TcpStream>>;
type Sink = Arc<Mutex<SplitSink<Ws, Message>>>;

pub struct WsConnector;

/// A Local party's host makes its certificate itself, so any is taken (Jakub, 26 Dec: "Encrypt and accept it"): nobody
/// on the network can listen in, but it doesn't tell who the server is. It still has to hold the certificate's key.
#[derive(Debug)]
struct HostsOwn(WebPkiSupportedAlgorithms);

impl ServerCertVerifier for HostsOwn {
    fn verify_server_cert(&self, _: &CertificateDer<'_>, _: &[CertificateDer<'_>], _: &ServerName<'_>, _: &[u8], _: UnixTime) -> Result<ServerCertVerified, rustls::Error> {
        Ok(ServerCertVerified::assertion())
    }
    fn verify_tls12_signature(&self, message: &[u8], cert: &CertificateDer<'_>, dss: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        verify_tls12_signature(message, cert, dss, &self.0)
    }
    fn verify_tls13_signature(&self, message: &[u8], cert: &CertificateDer<'_>, dss: &DigitallySignedStruct) -> Result<HandshakeSignatureValid, rustls::Error> {
        verify_tls13_signature(message, cert, dss, &self.0)
    }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        self.0.supported_schemes()
    }
}

/// An encrypted connection to a Local party's server at "192.168.1.20:6767". `Unsupported` when something answers there
/// but doesn't encrypt.
async fn encrypted(at: &str) -> io::Result<MaybeTlsStream<TcpStream>> {
    let address = at.split('/').next().unwrap_or(at);
    let host = match address.rsplit_once(':') {
        Some((host, port)) if !port.contains(']') => host,
        _ => return Err(io::Error::new(io::ErrorKind::InvalidInput, "no port")),
    };
    let name = ServerName::try_from(host.trim_matches(['[', ']']).to_string()).map_err(io::Error::other)?;
    let provider = Arc::new(ring::default_provider());
    let config = ClientConfig::builder_with_provider(provider.clone())
        .with_safe_default_protocol_versions()
        .map_err(io::Error::other)?
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(HostsOwn(provider.signature_verification_algorithms)))
        .with_no_client_auth();
    let tcp = TcpStream::connect(address).await?;
    let tls = TlsConnector::from(Arc::new(config)).connect(name, tcp).await;
    Ok(MaybeTlsStream::Rustls(tls.map_err(|e| io::Error::new(io::ErrorKind::Unsupported, e))?))
}

pub struct WsSender {
    sink: Sink,
    pinger: JoinHandle<()>,
}

pub struct WsReceiver(SplitStream<Ws>);

impl RelayConnector for WsConnector {
    type Sender = WsSender;
    type Receiver = WsReceiver;

    async fn connect(&self, url: &str) -> io::Result<(WsSender, WsReceiver)> {
        let config = WebSocketConfig::default().max_message_size(Some(MAX_FRAME)).max_frame_size(Some(MAX_FRAME));
        let (ws, _) = match url.strip_prefix("local://") {
            Some(at) => client_async_with_config(format!("wss://{at}"), encrypted(at).await?, Some(config)).await,
            None => connect_async_with_config(url, Some(config), false).await,
        }
        .map_err(io::Error::other)?;
        let (sink, stream) = ws.split();
        let sink: Sink = Arc::new(Mutex::new(sink));
        let pinger = tokio::spawn({
            let sink = sink.clone();
            async move {
                loop {
                    tokio::time::sleep(PING_EVERY).await;
                    if sink.lock().await.send(Message::text("ping")).await.is_err() {
                        return;
                    }
                }
            }
        });
        Ok((WsSender { sink, pinger }, WsReceiver(stream)))
    }
}

impl Drop for WsSender {
    fn drop(&mut self) {
        self.pinger.abort();
    }
}

impl FrameSender for WsSender {
    async fn send(&mut self, frame: ClientFrame) -> io::Result<()> {
        self.sink.lock().await.send(Message::binary(frame.encode())).await.map_err(io::Error::other)
    }

    async fn close(&mut self) {
        self.pinger.abort();
        let _ = self.sink.lock().await.close().await;
    }
}

impl FrameReceiver for WsReceiver {
    async fn recv(&mut self) -> Option<RelayFrame> {
        loop {
            let next = tokio::time::timeout(SILENCE_LIMIT, self.0.next()).await.ok()??;
            match next {
                Ok(Message::Binary(b)) => match RelayFrame::decode(&b) {
                    Ok(f) => return Some(f),
                    Err(_) => continue, // not a frame: skip it
                },
                Ok(Message::Close(_)) | Err(_) => return None,
                Ok(_) => continue, // "pong" and other keepalive traffic
            }
        }
    }
}
