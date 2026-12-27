//! AC6: the relay's room logic, limits and interfaces use the standard library only.

use std::fs;
use std::path::{Path, PathBuf};

fn rust_files(dir: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for entry in fs::read_dir(dir).unwrap_or_else(|_| panic!("{} is missing", dir.display())) {
        let path = entry.unwrap().path();
        if path.is_dir() {
            out.extend(rust_files(&path));
        } else if path.extension().is_some_and(|e| e == "rs") {
            out.push(path);
        }
    }
    out
}

/// Crate roots a pure module may name in `use` paths. `letsdubit_protocol`
/// is itself std-only (checked by dependency_rule).
const ALLOWED: [&str; 7] = ["std", "core", "alloc", "crate", "super", "self", "letsdubit_protocol"];

fn external_uses(text: &str) -> Vec<String> {
    text.lines()
        .map(str::trim)
        .filter_map(|l| l.strip_prefix("use ").or_else(|| l.strip_prefix("pub use ")))
        .map(|rest| rest.split([':', ';', '{', ' ']).next().unwrap_or("").to_string())
        .filter(|root| !ALLOWED.contains(&root.as_str()))
        .collect()
}

#[test]
fn relay_rooms_limits_and_ports_use_std_only() {
    let relay = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../server/relay/src");
    let mut found = Vec::new();
    let mut files = vec![relay.join("limits.rs")];
    files.extend(["rooms", "ports"].iter().flat_map(|dir| rust_files(&relay.join(dir))));
    for file in files {
        for root in external_uses(&fs::read_to_string(&file).unwrap()) {
            found.push(format!("dependency rule: {} uses `{root}`", file.display()));
        }
    }
    assert!(found.is_empty(), "{}", found.join("\n"));
}

#[test]
fn rule_flags_a_library_import() {
    assert_eq!(external_uses("use tokio::net::TcpListener;\nuse std::io;"), vec!["tokio"]);
    assert!(external_uses("use crate::ports::Connection;\nuse super::x;").is_empty());
}
