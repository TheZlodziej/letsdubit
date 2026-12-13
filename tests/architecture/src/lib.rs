//! Dependency-rule checks over `cargo metadata` output.
//!
//! Rule: every package under `client/core` or `shared/` may depend only on
//! other packages under `client/core` or `shared/`. Any other dependency
//! (crates.io, git, or a path elsewhere) breaks the rule. Dev-dependencies
//! (tests only) are allowed.

use serde_json::Value;
use std::path::Path;
use std::process::Command;

/// Folders (relative to the workspace root, `/`-separated) that must stay library-free.
pub const PURE_ROOTS: [&str; 2] = ["client/core", "shared"];

/// One broken rule, ready to print.
#[derive(Debug, PartialEq, Eq)]
pub struct Violation {
    pub package: String,
    pub dependency: String,
}

impl std::fmt::Display for Violation {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "dependency rule: `{}` (client/core or shared/) must not depend on third-party crate `{}`",
            self.package, self.dependency
        )
    }
}

/// Runs `cargo metadata --no-deps` for the workspace at `root`.
pub fn workspace_metadata(root: &Path) -> Value {
    let cargo = std::env::var("CARGO").unwrap_or_else(|_| "cargo".into());
    let out = Command::new(cargo)
        .args(["metadata", "--format-version", "1", "--no-deps", "--offline"])
        .current_dir(root)
        .output()
        .expect("cargo metadata should run");
    assert!(
        out.status.success(),
        "cargo metadata failed: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    serde_json::from_slice(&out.stdout).expect("cargo metadata prints JSON")
}

/// Path of a package's folder relative to the workspace root, `/`-separated.
fn relative_dir(manifest_path: &str, root: &str) -> String {
    let norm = |s: &str| s.replace('\\', "/").trim_end_matches('/').to_lowercase();
    let manifest = norm(manifest_path);
    let root = norm(root);
    let dir = manifest.trim_end_matches("/cargo.toml");
    dir.strip_prefix(&root)
        .unwrap_or(dir)
        .trim_start_matches('/')
        .to_string()
}

fn is_pure(rel_dir: &str) -> bool {
    PURE_ROOTS
        .iter()
        .any(|r| rel_dir == *r || rel_dir.starts_with(&format!("{r}/")))
}

/// Relative folders of every workspace package.
pub fn package_dirs(metadata: &Value) -> Vec<String> {
    let root = metadata["workspace_root"].as_str().unwrap_or_default();
    metadata["packages"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|p| relative_dir(p["manifest_path"].as_str().unwrap_or_default(), root))
        .collect()
}

/// Every dependency of a client/core or shared/ package that is not itself pure.
pub fn violations(metadata: &Value) -> Vec<Violation> {
    let root = metadata["workspace_root"].as_str().unwrap_or_default();
    let mut found = Vec::new();
    for pkg in metadata["packages"].as_array().into_iter().flatten() {
        let dir = relative_dir(pkg["manifest_path"].as_str().unwrap_or_default(), root);
        if !is_pure(&dir) {
            continue;
        }
        for dep in pkg["dependencies"].as_array().into_iter().flatten() {
            // Test-only crates never ship in the app.
            if dep["kind"].as_str() == Some("dev") {
                continue;
            }
            let allowed = dep["path"]
                .as_str()
                .map(|p| is_pure(&relative_dir(&format!("{p}/Cargo.toml"), root)))
                .unwrap_or(false);
            if !allowed {
                found.push(Violation {
                    package: pkg["name"].as_str().unwrap_or_default().to_string(),
                    dependency: dep["name"].as_str().unwrap_or_default().to_string(),
                });
            }
        }
    }
    found
}
