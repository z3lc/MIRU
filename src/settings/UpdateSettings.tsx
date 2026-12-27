import { useEffect, useMemo, useState } from "react";
import { version as packageVersion } from "../../package.json";

type GitHubRelease = {
  tag_name: string;
  name: string;
  body: string;
  html_url: string;
  published_at: string;
  prerelease: boolean;
};

const SPOOF_KEY = "miru-dev-version-spoof";
function cleanVersion(value: string) { return value.trim().replace(/^v/i, ""); }
function compareVersions(a: string, b: string) {
  const parse = (value: string) => cleanVersion(value).split(/[.+-]/).slice(0, 3).map(part => Number.parseInt(part, 10) || 0);
  const left = parse(a), right = parse(b);
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  return 0;
}

export function UpdateSettings() {
  const [release, setRelease] = useState<GitHubRelease | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const [spoofVersion] = useState(() => localStorage.getItem(SPOOF_KEY) || "");
  const currentVersion = spoofVersion || packageVersion;

  const checkForUpdates = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("https://api.github.com/repos/z3lc/MIRU/releases/latest", {
        headers: { Accept: "application/vnd.github+json" },
        cache: "no-store",
      });
      if (!response.ok) throw new Error(response.status === 404 ? "No published stable release was found." : `GitHub returned HTTP ${response.status}.`);
      const data = await response.json() as GitHubRelease;
      if (!data.tag_name) throw new Error("GitHub returned an invalid release record.");
      setRelease(data);
      setCheckedAt(new Date());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't reach GitHub. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void checkForUpdates(); }, []);

  const comparison = useMemo(() => release ? compareVersions(currentVersion, release.tag_name) : 0, [currentVersion, release]);
  const releaseNotes = (release?.body || "No release notes were provided for this version.")
    .split("\n")
    .map(line => line.replace(/^#{1,6}\s*/, "").replace(/^-\s+/, "• ").replace(/\*\*(.*?)\*\*/g, "$1").replace(/`/g, "").replace(/\[(.*?)\]\((.*?)\)/g, "$1"))
    .join("\n")
    .trim();
  const isAhead = comparison > 0;
  const isBehind = comparison < 0;

  return (
    <section className="settings-card update-settings">
      <header className="update-settings-heading">
        <span className="update-settings-icon miru-symbol" aria-hidden="true">system_update</span>
        <div>
          <h2>Updates</h2>
          <p>See whether you're running the latest version of MIRU.</p>
        </div>
        <button className="update-refresh-button" onClick={() => void checkForUpdates()} disabled={loading} title="Check again">
          <span className={`miru-symbol ${loading ? "update-spinning" : ""}`} aria-hidden="true">refresh</span>
          Check
        </button>
      </header>

      {loading && !release ? (
        <div className="update-status"><span className="miru-symbol update-spinning" aria-hidden="true">progress_activity</span><span>Checking GitHub for the latest release…</span></div>
      ) : error && !release ? (
        <div className="update-status update-error"><span className="miru-symbol" aria-hidden="true">cloud_off</span><span>{error}</span></div>
      ) : release ? (
        <>
          <div className={`update-result ${isAhead ? "ahead" : isBehind ? "behind" : "current"}`}>
            <span className="miru-symbol update-result-icon" aria-hidden="true">{isAhead ? "auto_awesome" : isBehind ? "system_update_alt" : "check_circle"}</span>
            <div className="update-result-copy">
              <strong>{isAhead ? "Y-you're ahead a version? I-it can't be... you're THE CHOSEN ONE?!" : isBehind ? "An update is available" : "You're up to date"}</strong>
              <span>{isAhead ? "Your build is newer than the latest published stable release." : isBehind ? "There's a newer version ready for you on GitHub." : "You're running the latest published stable release."}</span>
            </div>
          </div>

          <div className="update-version-grid">
            <div className="update-version-card">
              <span>YOUR VERSION</span>
              <strong>v{cleanVersion(currentVersion)}</strong>
              {spoofVersion && <small>Developer spoof active</small>}
            </div>
            <div className="update-version-card">
              <span>LATEST VERSION</span>
              <strong>v{cleanVersion(release.tag_name)}</strong>
              <small>{new Date(release.published_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</small>
            </div>
          </div>

          <div className="update-release-details">
            <div className="update-release-heading">
              <div><h3>{release.name || release.tag_name}</h3><span>Release notes</span></div>
              {release.prerelease && <span className="update-prerelease">Pre-release</span>}
            </div>
            <p>{releaseNotes}</p>
          </div>

          <a className="update-github-link" href={release.html_url} target="_blank" rel="noreferrer">
            <span className="miru-symbol" aria-hidden="true">open_in_new</span>
            View release on GitHub
            <span className="miru-symbol update-link-arrow" aria-hidden="true">arrow_outward</span>
          </a>
          {checkedAt && <span className="update-checked-at">Last checked {checkedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}
        </>
      ) : null}
    </section>
  );
}
