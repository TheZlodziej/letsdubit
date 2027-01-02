//! The browser player: the same core `PlayerSession` as on desktop, driven
//! from JavaScript. JavaScript owns the WebSocket and the timers; every call
//! returns the effects to carry out as JSON:
//!
//! `[{"connect":"wss://…"},{"send":[1,3,…]},{"retryAfterMs":1000},{"disconnect":true}]`

use letsdubit_codec_json::JsonCodec;
use letsdubit_codec_json::views::PlayerJson;
use letsdubit_core::id::Id;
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
pub struct PlayerClient(PlayerSession<JsonCodec>, MemoryClips, MemoryResult);

#[wasm_bindgen]
impl PlayerClient {
    #[wasm_bindgen(constructor)]
    pub fn new(relay_url: String, code: String, name: String, key: String, last_key: String) -> Self {
        let (clips, result) = (MemoryClips::default(), MemoryResult::default());
        let session = PlayerSession::new(relay_url, code, name, Device::Browser, JsonCodec)
            .with_keys(key, last_key)
            .with_clips(Box::new(clips.clone()))
            .with_result(Box::new(result.clone()));
        Self(session, clips, result)
    }

    /// The dubbed video the host sent (DUB-31); empty until all of it is in.
    #[wasm_bindgen(js_name = resultVideo)]
    pub fn result_video(&self) -> Vec<u8> {
        self.2.video()
    }

    /// The host's whole export as a zip (Jakub, 17 Dec 22:14); empty until all of it is in.
    #[wasm_bindgen(js_name = resultZip)]
    pub fn result_zip(&self) -> Vec<u8> {
        self.2.zip()
    }

    /// The party's project file, once the host allowed it and all of it came (DUB-55); empty before.
    #[wasm_bindgen(js_name = projectFile)]
    pub fn project_file(&self) -> Vec<u8> {
        self.2.1.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// Asks the host for the project file (DUB-55).
    #[wasm_bindgen(js_name = wantProject)]
    pub fn want_project(&mut self) -> String {
        effects(self.0.want_project())
    }

    /// Its subtitles: `kind` is "srt" or "vtt"; "name" is the zip's file name.
    #[wasm_bindgen(js_name = resultText)]
    pub fn result_text(&self, kind: &str) -> String {
        self.2.text(kind)
    }

    /// The clips the host sent (DUB-31): `[{"line":{…},"leadMs":2000}]`; `clipBytes(i)` is the i-th one's video.
    pub fn clips(&self) -> String {
        self.1.list()
    }

    #[wasm_bindgen(js_name = clipBytes)]
    pub fn clip_bytes(&self, i: usize) -> Vec<u8> {
        self.1.bytes(i)
    }

    /// A kept take for the host (DUB-31): mono samples at `rate`.
    #[wasm_bindgen(js_name = sendTake)]
    pub fn send_take(
        &mut self,
        line: String,
        start_ms: u64,
        samples: Vec<f32>,
        rate: u32,
        tries: u32,
        normalize: bool,
    ) -> String {
        let Some(line) = Id::parse(&line) else { return effects(vec![]) };
        effects(self.0.send_take(
            line,
            start_ms,
            letsdubit_core::wav::encode_mono16(&samples, rate),
            tries,
            normalize,
        ))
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

    /// A new name in the party (DUB-36).
    pub fn rename(&mut self, name: &str) -> String {
        effects(self.0.rename(name))
    }

    /// Back in the lobby, or out of it for a game (DUB-49).
    #[wasm_bindgen(js_name = setInLobby)]
    pub fn set_in_lobby(&mut self, here: bool) -> String {
        effects(self.0.set_in_lobby(here))
    }

    /// On Record, or done there: its last take is kept (DUB-213).
    #[wasm_bindgen(js_name = setAtRecord)]
    pub fn set_at_record(&mut self, on: bool) -> String {
        effects(self.0.set_at_record(on))
    }

    /// A line is being recorded, or no longer (DUB-219).
    #[wasm_bindgen(js_name = setTaking)]
    pub fn set_taking(&mut self, on: bool) -> String {
        effects(self.0.set_taking(on))
    }

    /// Asks for the clips that couldn't be kept once more (DUB-219).
    #[wasm_bindgen(js_name = wantClips)]
    pub fn want_clips(&mut self) -> String {
        effects(self.0.want_clips())
    }

    /// The view as JSON, shaped like `PlayerView` in client/ui/src/ports.
    pub fn view(&self) -> String {
        serde_json::to_string(&PlayerJson::from(&self.0.view())).expect("views always serialize")
    }
}

/// The dubbed video and its subtitles, kept in memory like the clips (DUB-31).
#[derive(Clone, Default)]
struct MemoryResult(std::sync::Arc<std::sync::Mutex<Option<letsdubit_core::ports::ResultBundle>>>, std::sync::Arc<std::sync::Mutex<Vec<u8>>>);

impl letsdubit_core::ports::ResultStore for MemoryResult {
    fn save(&self, r: &letsdubit_core::ports::ResultBundle) -> std::io::Result<()> {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(r.clone());
        Ok(())
    }

    /// The party's project file (DUB-55); its name is in the view.
    fn save_project(&self, _name: &str, file: &[u8]) -> std::io::Result<()> {
        *self.1.lock().unwrap_or_else(|e| e.into_inner()) = file.to_vec();
        Ok(())
    }
}

impl MemoryResult {
    fn video(&self) -> Vec<u8> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|r| r.video.clone()).unwrap_or_default()
    }

    /// The host's whole export, zipped (Jakub, 17 Dec 22:14).
    fn zip(&self) -> Vec<u8> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|r| r.zip.clone()).unwrap_or_default()
    }

    /// "vtt", "srt" or the zip's "name".
    fn text(&self, kind: &str) -> String {
        let r = self.0.lock().unwrap_or_else(|e| e.into_inner());
        let Some(r) = r.as_ref() else { return String::new() };
        match kind {
            "vtt" => r.vtt.clone(),
            "name" => r.name.clone(),
            _ => r.srt.clone(),
        }
    }
}

/// The clips the host sent, kept in memory: a browser has no folder for them (DUB-31).
#[derive(Clone, Default)]
struct MemoryClips(std::sync::Arc<std::sync::Mutex<Vec<MemoryClip>>>);

struct MemoryClip {
    line: letsdubit_core::game::LineInfo,
    character: String,
    lead_ms: u64,
    voice: Vec<u8>,
    bytes: Vec<u8>,
}

impl letsdubit_core::ports::ClipStore for MemoryClips {
    fn save(
        &self,
        line: &letsdubit_core::game::LineInfo,
        character: &str,
        lead_ms: u64,
        voice: &[u8],
        bytes: &[u8],
    ) -> std::io::Result<()> {
        let mut all = self.0.lock().unwrap_or_else(|e| e.into_inner());
        all.retain(|c| c.line.id != line.id);
        all.push(MemoryClip { line: line.clone(), character: character.to_string(), lead_ms, voice: voice.to_vec(), bytes: bytes.to_vec() });
        Ok(())
    }

    fn remove(&self, line: &Id) -> std::io::Result<()> {
        let mut all = self.0.lock().unwrap_or_else(|e| e.into_inner());
        all.retain(|c| c.line.id != *line);
        Ok(())
    }
}

impl MemoryClips {
    /// `[{"line":{…},"leadMs":2000,"voice":[…]}]`, in the order `bytes` numbers them.
    fn list(&self) -> String {
        let all = self.0.lock().unwrap_or_else(|e| e.into_inner());
        #[derive(Serialize)]
        #[serde(rename_all = "camelCase")]
        struct Line<'a> {
            id: String,
            character: String,
            start_ms: u64,
            end_ms: u64,
            text: &'a str,
        }
        #[derive(Serialize)]
        #[serde(rename_all = "camelCase")]
        struct Clip<'a> {
            line: Line<'a>,
            lead_ms: u64,
            voice: &'a [u8],
        }
        let list: Vec<_> = all
            .iter()
            .map(|MemoryClip { line: l, character, lead_ms, voice, .. }| Clip {
                line: Line {
                    id: l.id.to_string(),
                    character: character.clone(),
                    start_ms: l.start_ms,
                    end_ms: l.end_ms,
                    text: &l.text,
                },
                lead_ms: *lead_ms,
                voice,
            })
            .collect();
        serde_json::to_string(&list).expect("clips always serialize")
    }

    fn bytes(&self, i: usize) -> Vec<u8> {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(i)
            .map(|c| c.bytes.clone())
            .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use letsdubit_core::game::LineInfo;
    use letsdubit_core::ports::ClipStore;

    // Jakub, 17 Dec 17:13: "When someone joins and starts the game nothing happens for the browser guy".
    #[test]
    fn a_browser_keeps_its_clips_and_lists_them() {
        let clips = MemoryClips::default();
        let line = LineInfo {
            id: Id::parse("3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c").unwrap(),
            character: Id::parse("00010203-0405-4607-8809-0a0b0c0d0e0f").unwrap(),
            start_ms: 2000,
            end_ms: 3000,
            text: "Go".into(),
        };
        clips.save(&line, "Vela", 2000, &[], b"mp4").unwrap();
        clips.save(&line, "Vela", 1500, &[0, 180], b"newer").unwrap();
        assert_eq!(
            clips.list(),
            r#"[{"line":{"id":"3f2b8c1e-9a4d-4e7f-b2c6-1d0e5a9f8b7c","character":"Vela","startMs":2000,"endMs":3000,"text":"Go"},"leadMs":1500,"voice":[0,180]}]"#
        );
        assert_eq!(clips.bytes(0), b"newer");
        // The character went to someone else (DUB-38).
        clips.remove(&line.id).unwrap();
        assert_eq!(clips.list(), "[]");
    }

    // Jakub, 17 Dec 20:57: "the players do not see the final result ... and cannot export anything".
    #[test]
    fn a_browser_keeps_the_dubbed_video() {
        use letsdubit_core::ports::ResultStore;
        let r = MemoryResult::default();
        assert!(r.video().is_empty());
        r.save(&letsdubit_core::ports::ResultBundle { name: "Space Pirates.zip".into(), zip: b"PK".to_vec(), video: b"mp4".to_vec(), srt: "1\nsrt".into(), vtt: "WEBVTT".into() }).unwrap();
        assert_eq!(r.video(), b"mp4");
        // Jakub, 17 Dec 22:14: the whole export, zipped, to download.
        assert_eq!(r.zip(), b"PK");
        assert_eq!(r.text("name"), "Space Pirates.zip");
        assert_eq!(r.text("srt"), "1\nsrt");
        assert_eq!(r.text("vtt"), "WEBVTT");
    }

    #[test]
    fn joining_returns_effects_as_json() {
        let mut c = PlayerClient::new("ws://r".into(), "KXR-428".into(), "Ola".into(), "new".into(), "last".into());
        assert_eq!(c.join(), r#"[{"connect":"ws://r"}]"#);
        assert!(c.connected().starts_with(format!(r#"[{{"send":[{},3,"#, letsdubit_protocol::VERSION).as_str()));
        assert_eq!(c.frame(&[letsdubit_protocol::VERSION, 0xff]), "[]");
        assert!(c.view().contains(r#""status":"connecting""#));
        assert_eq!(c.connection_lost(), "[]");
        assert!(c.view().contains(r#""status":"unreachable""#));
    }
}
