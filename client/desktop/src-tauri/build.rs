use std::process::Command;

#[path = "src/branch_server.rs"]
mod branch_server;

fn main() {
    default_server();
    tauri_build::build()
}

/// The build's default Online server and browser link base: LETSDUBIT_RELAY_URL and LETSDUBIT_WEB_URL when set
/// (the release workflow and tools/build-desktop do), else the server of the branch being built.
fn default_server() {
    println!("cargo:rerun-if-changed=src/branch_server.rs");
    println!("cargo:rerun-if-env-changed=LETSDUBIT_RELAY_URL");
    println!("cargo:rerun-if-env-changed=LETSDUBIT_WEB_URL");
    // No git (a source archive, the Docker build): no default.
    let Some(branch) = git(&["rev-parse", "--abbrev-ref", "HEAD"]) else { return };
    if let Some(head) = git(&["rev-parse", "--git-path", "HEAD"]) {
        println!("cargo:rerun-if-changed={head}");
    }
    let server = branch_server::branch_server(&branch);
    for (name, url) in [("LETSDUBIT_RELAY_URL", format!("wss://{server}/relay")), ("LETSDUBIT_WEB_URL", format!("https://{server}"))] {
        if std::env::var_os(name).is_none() {
            println!("cargo:rustc-env={name}={url}");
        }
    }
}

fn git(args: &[&str]) -> Option<String> {
    let out = Command::new("git").args(args).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
}
