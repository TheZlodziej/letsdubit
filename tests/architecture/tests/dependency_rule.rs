//! AC7: client/core and shared/ use no third-party crates.

use architecture_tests::{package_dirs, violations, workspace_metadata, Violation};
use serde_json::json;
use std::path::Path;

fn repo_root() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().parent().unwrap()
}

#[test]
fn client_core_is_a_workspace_member() {
    let dirs = package_dirs(&workspace_metadata(repo_root()));
    assert!(
        dirs.iter().any(|d| d == "client/core"),
        "client/core is not a workspace member; members: {dirs:?}"
    );
}

#[test]
fn client_core_and_shared_have_no_third_party_dependencies() {
    let found = violations(&workspace_metadata(repo_root()));
    let lines: Vec<String> = found.iter().map(ToString::to_string).collect();
    assert!(found.is_empty(), "{}", lines.join("\n"));
}

#[test]
fn rule_reports_a_third_party_crate_by_name() {
    let metadata = json!({
        "workspace_root": "/repo",
        "packages": [{
            "name": "letsdubit-core",
            "manifest_path": "/repo/client/core/Cargo.toml",
            "dependencies": [
                { "name": "letsdubit-protocol", "path": "/repo/shared/protocol" },
                { "name": "serde" }
            ]
        }]
    });
    let found = violations(&metadata);
    assert_eq!(
        found,
        vec![Violation { package: "letsdubit-core".into(), dependency: "serde".into() }]
    );
    assert!(found[0].to_string().contains("`serde`"));
}

#[test]
fn rule_ignores_packages_outside_core_and_shared() {
    let metadata = json!({
        "workspace_root": "C:\\repo",
        "packages": [{
            "name": "adapter-ffmpeg",
            "manifest_path": "C:\\repo\\client\\adapters\\media-ffmpeg\\Cargo.toml",
            "dependencies": [{ "name": "tokio" }]
        }]
    });
    assert!(violations(&metadata).is_empty());
}

#[test]
fn rule_allows_test_only_crates() {
    let metadata = json!({
        "workspace_root": "/repo",
        "packages": [{
            "name": "letsdubit-core",
            "manifest_path": "/repo/client/core/Cargo.toml",
            "dependencies": [{ "name": "serde_json", "kind": "dev" }]
        }]
    });
    assert!(violations(&metadata).is_empty());
}
