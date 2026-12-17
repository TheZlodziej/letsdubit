//! The web app on a local server (DUB-31): files from a folder over self-signed https (rustls, rcgen).

use std::io;
use std::path::PathBuf;

/// What a local server serves besides the relay: the web app's built files, and its certificate.
pub struct Site {
    pub dir: PathBuf,
    pub cert_pem: String,
    pub key_pem: String,
}

/// A self-signed certificate (PEM) and its key for these host names and addresses.
pub fn self_signed(names: Vec<String>) -> io::Result<(String, String)> {
    let _ = names;
    Err(io::Error::other("not yet"))
}
