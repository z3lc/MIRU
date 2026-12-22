// Windows uses the same isolated SOCKS5-based Aether lifecycle as the other desktop builds.
// Keeping a platform-specific module gives Windows room for process, path, and permission
// differences without changing the Linux implementation or the iOS WireGuard-only path.
include!("warp.rs");
