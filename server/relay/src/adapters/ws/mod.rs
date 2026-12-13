//! WebSocket adapter over tokio-tungstenite.

use crate::ports::{Connection, Incoming, Listener, Outgoing};
use futures_util::{SinkExt, StreamExt};
use std::io;
use std::net::SocketAddr;
use tokio::net::{TcpListener, TcpStream, ToSocketAddrs};
use dubparty_protocol::MAX_FRAME;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::{accept_async_with_config, tungstenite::Message, WebSocketStream};

pub struct WsListener {
    tcp: TcpListener,
}

impl WsListener {
    pub async fn bind(addr: impl ToSocketAddrs) -> io::Result<Self> {
        Ok(Self { tcp: TcpListener::bind(addr).await? })
    }

    pub fn local_addr(&self) -> SocketAddr {
        self.tcp.local_addr().expect("bound listener has an address")
    }
}

impl Listener for WsListener {
    type Conn = WsConnection;

    async fn accept(&mut self) -> io::Result<WsConnection> {
        // The WebSocket handshake runs later, on the connection's own task,
        // so a slow client cannot hold up everyone else's accept.
        let (stream, _) = self.tcp.accept().await?;
        Ok(WsConnection { state: State::Handshake(Some(stream)) })
    }
}

pub struct WsConnection {
    state: State,
}

enum State {
    Handshake(Option<TcpStream>),
    Open(Box<WebSocketStream<TcpStream>>),
    Closed,
}

impl WsConnection {
    async fn ws(&mut self) -> Option<&mut WebSocketStream<TcpStream>> {
        if let State::Handshake(stream) = &mut self.state {
            let stream = stream.take()?;
            // Frames larger than the protocol allows are refused by the library.
            let config = WebSocketConfig::default().max_message_size(Some(MAX_FRAME)).max_frame_size(Some(MAX_FRAME));
            self.state = match accept_async_with_config(stream, Some(config)).await {
                Ok(ws) => State::Open(Box::new(ws)),
                Err(_) => State::Closed,
            };
        }
        match &mut self.state {
            State::Open(ws) => Some(ws),
            _ => None,
        }
    }
}

impl Connection for WsConnection {
    async fn recv(&mut self) -> Option<Incoming> {
        let ws = self.ws().await?;
        loop {
            match ws.next().await? {
                Ok(Message::Text(t)) => return Some(Incoming::Text(t.to_string())),
                Ok(Message::Binary(b)) => return Some(Incoming::Binary(b.to_vec())),
                Ok(Message::Close(_)) | Err(_) => return None,
                Ok(_) => continue, // ping/pong frames are handled by the library
            }
        }
    }

    async fn send(&mut self, msg: Outgoing) -> io::Result<()> {
        let frame = match msg {
            Outgoing::Text(t) => Message::text(t),
            Outgoing::Binary(b) => Message::binary(b),
        };
        match self.ws().await {
            Some(ws) => ws.send(frame).await.map_err(io::Error::other),
            None => Err(io::ErrorKind::NotConnected.into()),
        }
    }
}
