//! Jakub, 17 Dec 13:17: "2 warnings when building" (an unused variable in the ffmpeg adapter). Unused code is an error
//! in every crate, so `cargo test` fails on it instead of the build printing a warning.

use std::fs;
use std::path::Path;

fn root() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().parent().unwrap()
}

#[test]
fn the_workspace_denies_unused_code() {
    let toml = fs::read_to_string(root().join("Cargo.toml")).unwrap();
    assert!(toml.contains("[workspace.lints.rust]"), "Cargo.toml needs a [workspace.lints.rust] table");
    assert!(toml.contains(r#"unused = { level = "deny", priority = -1 }"#), "the workspace must deny unused code");
}

#[test]
fn every_crate_takes_the_workspace_lints() {
    let toml = fs::read_to_string(root().join("Cargo.toml")).unwrap();
    let members: Vec<&str> = toml.split("members = [").nth(1).unwrap().split(']').next().unwrap().lines()
        .map(|l| l.trim().trim_end_matches(',').trim_matches('"')).filter(|l| !l.is_empty()).collect();
    assert!(members.len() > 10, "{members:?}");
    for m in members {
        let own = fs::read_to_string(root().join(m).join("Cargo.toml")).unwrap();
        assert!(own.contains("[lints]\nworkspace = true") || own.contains("[lints]\r\nworkspace = true"), "{m} must have [lints] workspace = true");
    }
}
