//! Let's dub it! wire protocol, shared by the relay and every client.
//! Standard library only.

pub mod chunk;
mod coded;
mod frames;
mod payload;
mod rules;
mod sha256;
mod wire;

pub use coded::coded;
pub use frames::{ClientFrame, DecodeError, Device, ErrorCode, PeerId, PlayerInfo, RelayFrame, Route, HOST, MAX_FRAME, VERSION};
pub use payload::Payload;
pub use rules::{clean_name, display_code, name_char, name_key, normalize_code, validate_name, NameError, CODE_DIGITS, CODE_LEN, CODE_LETTERS, MAX_NAME_CHARS, MAX_PLAYERS};
pub use sha256::{sha256, Sha256};
