//! Why something failed, as a code the UI says in the user's language (DUB-181). Every one is in `reasons` in the UI's language
//! files.

use std::io;

/// The reason `key` ("port_used"), with what goes into its text.
pub use letsdubit_protocol::coded as reason;

/// The reason in an error. One with neither a code nor a known kind keeps its own words, to be reported.
pub fn why(e: io::Error) -> String {
    use io::ErrorKind::*;
    let said = e.to_string();
    let key = match e.kind() {
        _ if said.starts_with('@') => return said,
        StorageFull | QuotaExceeded => "disk_full",
        PermissionDenied | ReadOnlyFilesystem => "no_permission",
        NotFound => "not_found",
        InvalidData => "damaged",
        _ => return said,
    };
    reason(key, &[])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_error_says_its_own_code_then_its_kinds_then_its_words() {
        assert_eq!(why(io::Error::new(io::ErrorKind::NotFound, reason("copy_missing", &[]))), "@copy_missing");
        assert_eq!(why(io::ErrorKind::StorageFull.into()), "@disk_full");
        assert_eq!(why(io::ErrorKind::PermissionDenied.into()), "@no_permission");
        assert_eq!(why(io::ErrorKind::NotFound.into()), "@not_found");
        assert_eq!(why(io::Error::new(io::ErrorKind::InvalidData, "EOF while parsing")), "@damaged");
        assert_eq!(why(io::Error::other("ffmpeg could not mix the video")), "ffmpeg could not mix the video");
    }
}
