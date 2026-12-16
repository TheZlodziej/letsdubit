//! The browser player: the same core `PlayerSession` as on desktop, driven
//! from JavaScript. JavaScript owns the WebSocket and the timers; every call
//! returns the effects to carry out as JSON:
//!
//! `[{"connect":"wss://…"},{"send":[1,3,…]},{"retryAfterMs":1000},{"disconnect":true}]`

use letsdubit_codec_json::views::PlayerJson;
use letsdubit_codec_json::JsonCodec;
use letsdubit_core::player::PlayerSession;
use letsdubit_core::session::{Effect, Session};
use letsdubit_protocol::{Device, RelayFrame};
use serde::Serialize;
use wasm_bindgen::prelude::*;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
enum EffectJson {
    Connect(String),
    Send(Vec<u8>),
    RetryAfterMs(u64),
    Disconnect(bool),
}

fn effects(fx: Vec<Effect>) -> String {
    let list: Vec<EffectJson> = fx
        .into_iter()
        .map(|e| match e {
            Effect::Connect(url) => EffectJson::Connect(url),
            Effect::Send(frame) => EffectJson::Send(frame.encode()),
            Effect::RetryAfter(d) => EffectJson::RetryAfterMs(d.as_millis() as u64),
            Effect::Disconnect => EffectJson::Disconnect(true),
        })
        .collect();
    serde_json::to_string(&list).expect("effects always serialize")
}

#[wasm_bindgen]
pub struct PlayerClient(PlayerSession<JsonCodec>);

#[wasm_bindgen]
impl PlayerClient {
    #[wasm_bindgen(constructor)]
    pub fn new(relay_url: String, code: String, name: String) -> Self {
        Self(PlayerSession::new(relay_url, code, name, Device::Browser, JsonCodec))
    }

    pub fn join(&mut self) -> String {
        effects(self.0.join())
    }

    pub fn connected(&mut self) -> String {
        effects(self.0.connected())
    }

    /// A binary message from the relay. Anything that is not a frame is ignored.
    pub fn frame(&mut self, bytes: &[u8]) -> String {
        match RelayFrame::decode(bytes) {
            Ok(f) => effects(self.0.frame(f)),
            Err(_) => effects(vec![]),
        }
    }

    #[wasm_bindgen(js_name = connectionLost)]
    pub fn connection_lost(&mut self) -> String {
        effects(self.0.connection_lost())
    }

    #[wasm_bindgen(js_name = retryDue)]
    pub fn retry_due(&mut self) -> String {
        effects(self.0.retry_due())
    }

    pub fn leave(&mut self) -> String {
        effects(self.0.leave())
    }

    #[wasm_bindgen(js_name = setMicReady)]
    pub fn set_mic_ready(&mut self, ready: bool) -> String {
        effects(self.0.set_mic_ready(ready))
    }

    /// The view as JSON, shaped like `PlayerView` in client/ui/src/ports.
    pub fn view(&self) -> String {
        serde_json::to_string(&PlayerJson::from(&self.0.view())).expect("views always serialize")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn joining_returns_effects_as_json() {
        let mut c = PlayerClient::new("ws://r".into(), "KXR-428".into(), "Ola".into());
        assert_eq!(c.join(), r#"[{"connect":"ws://r"}]"#);
        assert!(c.connected().starts_with(r#"[{"send":[1,3,"#));
        assert_eq!(c.frame(&[0xff]), "[]");
        assert!(c.view().contains(r#""status":"connecting""#));
        assert_eq!(c.connection_lost(), "[]");
        assert!(c.view().contains(r#""status":"unreachable""#));
    }
}
