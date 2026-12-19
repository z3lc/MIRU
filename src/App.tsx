
import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import { searchBoorus, SOURCES, type BooruPost } from "./booru";
import "./style.css";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { listen } from "@tauri-apps/api/event";

type Quality = "full" | "medium" | "low";
type SettingsSection =
  | "appearance"
  | "sources"
  | "content"
  | "integrations";

type Settings = {
  quality: Quality;
  sources: Record<string, boolean>;
  nsfw: boolean;
  nightMode: boolean;
  nightDim: number;
  compactGallery: boolean;
  reduceMotion: boolean;
  showSource: boolean;
  cacheSizeMb: number;
  blacklistedTags: string[];
  wallpaperUrl: string;
  wallpaperDim: number;
  glassBlur: number;
  photoPrismUrl: string;
  photoPrismUsername: string;
  warpEnabled: boolean;
};

type Download = {
  name: string;
  path: string;
  destination?: string;
  url: string;
  previewUrl: string;
  source: string;
  fileType: string;
  status: string;
  downloadedBytes: number;
  totalBytes: number | null;
};

type WarpStatus = {
  enabled: boolean;
  starting: boolean;
  connected: boolean;
  message: string;
  lastLog: string;
};

const DEFAULT_SETTINGS: Settings = {
  quality: "medium",
  sources: Object.fromEntries(SOURCES.map(s => [s, true])),
  nsfw: false,
  nightMode: false,
  nightDim: 45,
  compactGallery: false,
  reduceMotion: false,
  showSource: true,
  cacheSizeMb: 512,
  blacklistedTags: [],
  wallpaperUrl: "",
  wallpaperDim: 55,
  glassBlur: 24,
  photoPrismUrl: "https://example.com/ or http://IP:PORT/",
  photoPrismUsername: "admin",
  warpEnabled: false,
};

function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem("miru-settings") || "{}");

    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      sources: { ...DEFAULT_SETTINGS.sources, ...saved.sources },
      blacklistedTags: Array.isArray(saved.blacklistedTags)
        ? saved.blacklistedTags
        : [],
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function postKey(post: BooruPost) {
  return `${post.source}:${post.id}`;
}

export default function App() {
  const [downloads, setDownloads] = useState<Download[]>([]);
  const [showDownloads, setShowDownloads] = useState(false);
  const [tagInput, setTagInput] = useState("");

const [searchTags, setSearchTags] = useState<string[]>([]);
const [tagDraft, setTagDraft] = useState("");
const searchInputRef = useRef<HTMLInputElement>(null);

function normaliseTag(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}


function commitSearchTags(values: string[]) {
  const additions = values
    .map(normaliseTag)
    .filter(Boolean);

  const next = [...new Set([...searchTags, ...additions])];

  setSearchTags(next);
  setQuery(next.join(" "));
  setTagDraft("");
  setPage(1);
}

function commitSearchTag(value = tagDraft) {
  commitSearchTags([value]);
}

function removeSearchTag(index: number) {
  const next = searchTags.filter((_, i) => i !== index);

  setSearchTags(next);
  setQuery(next.join(" "));
  setPage(1);
}

function changeQuery(value: string) {
  const tags = [...new Set(
    value
      .split(/[\s,]+/)
      .map(normaliseTag)
      .filter(Boolean)
  )];

  setSearchTags(tags);
  setTagDraft("");
  setQuery(tags.join(" "));
  setPage(1);
}

const [photoPrismPassword, setPhotoPrismPassword] = useState("");
const [photoPrismStatus, setPhotoPrismStatus] = useState<
  "idle" | "testing" | "connected" | "error"
>("idle");
const [photoPrismPasswordSaved, setPhotoPrismPasswordSaved] = useState(false);
const [photoPrismMessage, setPhotoPrismMessage] = useState("");

async function testPhotoPrismConnection(): Promise<boolean> {
  const serverUrl = settings.photoPrismUrl.trim().replace(/\/+$/, "");
  const username = settings.photoPrismUsername.trim();

  if (!serverUrl || !username || !photoPrismPassword.trim()) {
    setPhotoPrismStatus("error");
    setPhotoPrismMessage("Please fill in all three fields.");
    return false;
  }

  setPhotoPrismStatus("testing");
  setPhotoPrismMessage("Connecting to PhotoPrism...");

  try {
    const message = await invoke<string>("photoprism_test_connection", {
      serverUrl,
      username,
      appPassword: photoPrismPassword,
    });

    setPhotoPrismStatus("connected");
    setPhotoPrismMessage(message || "Successfully connected!");
    return true;
  } catch (error) {
    setPhotoPrismStatus("error");
    setPhotoPrismMessage(String(error));
    return false;
  }
}

async function savePhotoPrismConnection() {
  const connected = await testPhotoPrismConnection();

  if (!connected) return;

  try {
    await invoke("photoprism_store_password", {
      appPassword: photoPrismPassword,
    });

    setPhotoPrismPassword("");
    setPhotoPrismPasswordSaved(true);
    setPhotoPrismMessage("Connected! Your app password has been saved securely.");
  } catch (error) {
    setPhotoPrismStatus("error");
    setPhotoPrismMessage(`Connected, but couldn't save password: ${String(error)}`);
  }
}

const [query, setQuery] = useState("");
const [searchHistoryOpen, setSearchHistoryOpen] = useState(false);

const [recentSearches, setRecentSearches] = useState<string[]>(() => {
  try {
    return JSON.parse(localStorage.getItem("miru-recent-searches") || "[]");
  } catch {
    return [];
  }
});

const [wallpaperLayers, setWallpaperLayers] = useState({
  a: "",
  b: "",
});

const [activeWallpaperLayer, setActiveWallpaperLayer] = useState<"a" | "b">("a");
const wallpaperLayerRef = useRef(false);

const [searchCounts, setSearchCounts] = useState<Record<string, number>>(() => {
  try {
    return JSON.parse(localStorage.getItem("miru-search-counts") || "{}");
  } catch {
    return {};
  }
});

const lastCountedQuery = useRef("");
  const [source, setSource] = useState("All");
  const [posts, setPosts] = useState<BooruPost[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<BooruPost | null>(null);

  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [warpStatus, setWarpStatus] = useState<WarpStatus>({
  enabled: false,
  starting: false,
  connected: false,
  message: "WARP is disabled.",
  lastLog: "",
});

const [warpInitialised, setWarpInitialised] = useState(false);
const [warpBusy, setWarpBusy] = useState(false);
const [warpTesting, setWarpTesting] = useState(false);
const [warpLastTest, setWarpLastTest] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>("appearance");
  const [nsfwPrompt, setNsfwPrompt] = useState(false);

  const [favouritePosts, setFavouritePosts] = useState<BooruPost[]>(() => {
  try {
    return JSON.parse(localStorage.getItem("miru-favourite-posts") || "[]");
  } catch {
    return [];
  }
});

const [showForYou, setShowForYou] = useState(false);

  const [favourites, setFavourites] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("miru-favourites") || "[]");
    } catch {
      return [];
    }
  });

  const [showFavourites, setShowFavourites] = useState(false);

  const [contextMenu, setContextMenu] = useState<{
    post: BooruPost;
    x: number;
    y: number;
  } | null>(null);

  function openContextMenu(event: React.MouseEvent, post: BooruPost) {
    event.preventDefault();

    setContextMenu({
      post,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 225)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - 310)),
    });
  }

async function addToPhotoPrism(post: BooruPost) {
  const cleanUrl = post.imageUrl.split("?")[0];
  const extension = cleanUrl.split(".").pop()?.toLowerCase() || "jpg";

  const filename =
    `miru-${post.source.toLowerCase().replace(/[^a-z0-9]/g, "")}-${post.id}.${extension}`;

  // Internal unique ID. This is not a real filesystem path.
  const uploadId = `photoprism://${Date.now()}-${post.source}-${post.id}`;

  const download: Download = {
    name: filename,
    path: uploadId,
    destination: "PhotoPrism",
    url: post.imageUrl,
    previewUrl: post.previewUrl || post.sampleUrl || post.imageUrl,
    source: post.source,
    fileType: post.fileType || extension.toUpperCase(),
    status: "Uploading",
    downloadedBytes: 0,
    totalBytes: null,
  };

  setDownloads(current => [download, ...current]);
  setSelected(null);

  try {
    await invoke<string>("photoprism_upload", {
      serverUrl: settings.photoPrismUrl,
      imageUrl: post.imageUrl,
    });

    setDownloads(current =>
      current.map(item =>
        item.path === uploadId
          ? { ...item, status: "Uploaded" }
          : item
      )
    );
  } catch (error) {
    console.error("MIRU PhotoPrism upload failed:", error);

    setDownloads(current =>
      current.map(item =>
        item.path === uploadId
          ? { ...item, status: `Failed: ${String(error)}` }
          : item
      )
    );
  }
}

 async function saveImage(post: BooruPost) {
  const url = post.imageUrl;
  const cleanUrl = url.split("?")[0];
  const urlExtension = cleanUrl.split(".").pop()?.toLowerCase();

  const allowed = [
    "jpg", "jpeg", "png", "gif", "webp",
    "avif", "mp4", "webm",
  ];

  const extension = allowed.includes(urlExtension || "")
    ? urlExtension!
    : "jpg";

  const filename =
    `miru-${post.source.toLowerCase().replace(/[^a-z0-9]/g, "")}-${post.id}.${extension}`;

  try {
    const path = await save({
      title: "Save media",
      defaultPath: filename,
      filters: [{
        name: "Media",
        extensions: [extension],
      }],
    });

    if (!path) return;

    const download: Download = {
      name: filename,
      path,
      url,
      previewUrl: post.previewUrl || post.sampleUrl || url,
      source: post.source,
      fileType: post.fileType || extension.toUpperCase(),
      status: "Downloading",
      downloadedBytes: 0,
      totalBytes: null,
    };




setDownloads(current => [download, ...current]);
setSelected(null);

    try {
      await invoke("download_image", { url, path });

      setDownloads(current =>
        current.map(item =>
          item.path === path
            ? { ...item, status: "Saved" }
            : item
        )
      );
    } catch (error) {
      console.error("MIRU download failed:", error);

      setDownloads(current =>
        current.map(item =>
          item.path === path
            ? { ...item, status: `Failed: ${String(error)}` }
            : item
        )
      );
    }
  } catch (error) {
    console.error("Could not open save dialog:", error);
  }
}

const showWallpaper = useCallback((url: string) => {
  const nextIsA = !wallpaperLayerRef.current;
  wallpaperLayerRef.current = nextIsA;

  const layer = nextIsA ? "a" : "b";

  const image = new Image();

  image.onload = () => {
    setWallpaperLayers(current => ({
      ...current,
      [layer]: url,
    }));

    requestAnimationFrame(() => {
      setActiveWallpaperLayer(layer);
    });
  };

  image.onerror = () => {
    console.warn("MIRU wallpaper failed to load:", url);
  };

  image.src = url;
}, []);

  function hidePost(post: BooruPost) {
    setPosts(current =>
      current.filter(p => postKey(p) !== postKey(post))
    );

    if (selected && postKey(selected) === postKey(post)) {
      setSelected(null);
    }

    setContextMenu(null);
  }

  useEffect(() => {
    localStorage.setItem("miru-settings", JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
  let cancelled = false;

  async function restoreWarp() {
    try {
      const status = settings.warpEnabled
        ? await invoke<WarpStatus>("warp_start")
        : await invoke<WarpStatus>("warp_status");

      if (cancelled) return;

      setWarpStatus(status);

      if (status.connected) {
        setWarpLastTest(new Date().toLocaleTimeString());
      }
    } catch (error) {
      if (!cancelled) {
        setWarpStatus({
          enabled: settings.warpEnabled,
          starting: false,
          connected: false,
          message: String(error),
          lastLog: "",
        });
      }
    } finally {
      if (!cancelled) {
        setWarpInitialised(true);
      }
    }
  }

  void restoreWarp();

  return () => {
    cancelled = true;
  };
}, []);

  useEffect(() => {
    localStorage.setItem("miru-favourites", JSON.stringify(favourites));
  }, [favourites]);

  useEffect(() => {
  localStorage.setItem("miru-favourite-posts", JSON.stringify(favouritePosts));
}, [favouritePosts]);

useEffect(() => {
  localStorage.setItem("miru-recent-searches", JSON.stringify(recentSearches));
}, [recentSearches]);

useEffect(() => {
  localStorage.setItem("miru-search-counts", JSON.stringify(searchCounts));
}, [searchCounts]);

useEffect(() => {
  const url = settings.wallpaperUrl.trim();

  if (url) {
    showWallpaper(url);
  }
}, [settings.wallpaperUrl, showWallpaper]);


useEffect(() => {
  if (
    !warpInitialised ||
    (settings.warpEnabled && !warpStatus.connected)
  ) {
    return;
  }

  if (settings.wallpaperUrl.trim()) return;

  let cancelled = false;
  let searching = false;

  const loadWallpaper = async () => {
  console.log("MIRU: Automatic wallpaper refresh triggered.");
    if (searching || cancelled) return;

    const enabledSources = SOURCES.filter(
      name => settings.sources[name]
    );

    if (enabledSources.length === 0) {
      console.warn("MIRU: No wallpaper sources enabled.");
      return;
    }

    searching = true;

    try {
      // Try increasingly broad searches if providers return nothing.
      const queries = ["wallpaper", "landscape", "scenery"];
      let candidates: BooruPost[] = [];

      for (const query of queries) {
        if (cancelled) return;

        const results = await Promise.all(
          enabledSources.map(name =>
            searchBoorus(
              name,
              query,
              1,
              settings.cacheSizeMb
            )
          )
        );

        if (cancelled) return;

        const found = results.flatMap(result => result.posts);

        candidates = found.filter(post => {
          const rating = post.rating?.toLowerCase().trim() || "";

          // Never use explicitly adult or questionable artwork.
          const unsafe = [
            "e",
            "q",
            "explicit",
            "questionable",
            "nsfw",
          ].includes(rating);

          // Prefer still images.
          const stillImage =
            post.mediaKind !== "video" &&
            post.mediaKind !== "gif";

          // Prefer landscape images, but don't reject posts
          // just because a provider omitted their dimensions.
const hasDimensions = (post.width || 0) > 0 && (post.height || 0) > 0;

const desktopWallpaper =
  hasDimensions &&
  post.width >= 1920 &&
  post.height >= 1080 &&
  post.width / post.height >= 1.6;

return !unsafe && stillImage && desktopWallpaper && Boolean(post.imageUrl
          );
        });

        console.log(
          `MIRU wallpaper: "${query}" found ${found.length} posts, ${candidates.length} usable.`
        );

        if (candidates.length > 0) break;
      }

      if (cancelled) return;

      if (candidates.length === 0) {
        console.warn("MIRU: No suitable automatic wallpapers found.");
        return;
      }

      // Mix high-scoring images with some randomness.
      candidates.sort(
        (a, b) => (b.score || 0) - (a.score || 0)
      );

      const shortlist = candidates.slice(
        0,
        Math.min(30, candidates.length)
      );

      const chosen =
        shortlist[Math.floor(Math.random() * shortlist.length)];

if (chosen) {
  console.log("MIRU: New wallpaper selected:", chosen.imageUrl);
  showWallpaper(chosen.imageUrl);
} else {
  console.warn("MIRU: No wallpaper selected.");
}
    } catch (error) {
      console.error("MIRU wallpaper search failed:", error);
    } finally {
      searching = false;
    }
  };

  void loadWallpaper();

  const interval = window.setInterval(() => {
    void loadWallpaper();
  }, 180000);

  return () => {
    cancelled = true;
    window.clearInterval(interval);
  };
}, [
  settings.wallpaperUrl,
  settings.sources,
  settings.cacheSizeMb,
  showWallpaper,
  warpInitialised,
  settings.warpEnabled,
  warpStatus.connected,
]);


useEffect(() => {
  let unlisten: (() => void) | undefined;

  listen<{
    path: string;
    downloaded: number;
    total: number | null;
  }>("download-progress", event => {
    const { path, downloaded, total } = event.payload;

    setDownloads(current =>
      current.map(item =>
        item.path === path
          ? {
              ...item,
              downloadedBytes: downloaded,
              totalBytes: total,
            }
          : item
      )
    );
  }).then(fn => {
    unlisten = fn;
  });

  return () => unlisten?.();
}, []);


const recommendationQueries = useMemo(() => {
  return Object.entries(searchCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([search]) => search);
}, [searchCounts]);



// search use effect

 useEffect(() => {
  if (
  !warpInitialised ||
  (settings.warpEnabled && !warpStatus.connected)
) {
  setLoading(false);
  return;
}
  let cancelled = false;

  const activeQueries = showForYou
    ? recommendationQueries
    : [query.trim()];

  const timer = window.setTimeout(async () => {
    setLoading(true);
    setPosts([]);
    setErrors([]);
    setSelected(null);

    // Record normal searches, not For You searches.
    if (!showForYou) {
      const normalised = query.trim().toLowerCase();

      if (normalised && normalised !== lastCountedQuery.current) {
        lastCountedQuery.current = normalised;

        setSearchCounts(current => ({
          ...current,
          [normalised]: (current[normalised] || 0) + 1,
        }));

        setRecentSearches(current => [
          normalised,
          ...current.filter(item => item !== normalised),
        ].slice(0, 5));
      }
    }

    if (activeQueries.length === 0 || !activeQueries[0]) {
      setLoading(false);
      return;
    }

    try {
      const selectedSources =
        source === "All"
          ? SOURCES.filter(name => settings.sources[name])
          : settings.sources[source]
            ? [source]
            : [];

      if (selectedSources.length === 0) {
        setLoading(false);
        return;
      }

      const results = await Promise.all(
        selectedSources.flatMap(name =>
          activeQueries.map(search =>
            searchBoorus(
              name,
              search,
              page,
              settings.cacheSizeMb
            )
          )
        )
      );

      if (!cancelled) {
        const seen = new Set<string>();

        const allPosts = results
          .flatMap(result => result.posts)
          .filter(post => {
            const key = postKey(post);

            if (seen.has(key)) return false;
            seen.add(key);

            return (
              settings.nsfw ||
              ["g", "s", "safe"].includes(post.rating?.toLowerCase())
            );
          });

        setPosts(allPosts);
        setErrors(results.flatMap(result => result.errors));
      }
    } catch (error) {
      if (!cancelled) {
        console.error("MIRU search failed:", error);
        setErrors(["Search failed. Check the app console for details."]);
      }
    } finally {
      if (!cancelled) setLoading(false);
    }
  }, 350);

  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}, [
  query,
  source,
  page,
  settings.sources,
  settings.nsfw,
  settings.cacheSizeMb,
  showForYou,
  recommendationQueries,
  warpInitialised,
  settings.warpEnabled,
  warpStatus.connected,
]);

const visiblePosts = useMemo(() => {
  const blacklist = new Set(
    settings.blacklistedTags.map(tag => tag.toLowerCase())
  );

  const filtered = (showFavourites ? favouritePosts : posts).filter(post =>
    !post.tags.some(tag => blacklist.has(tag.toLowerCase()))
  );

  if (showForYou) {
    return filtered.filter(post => !favourites.includes(postKey(post)));
  }

  return filtered;
}, [
  posts,
  favouritePosts,
  favourites,
  showFavourites,
  showForYou,
  settings.blacklistedTags,
]);

  function updateSettings(patch: Partial<Settings>) {
    setSettings(current => ({ ...current, ...patch }));
  }


async function changeWarpEnabled(enabled: boolean) {
  if (warpBusy) return;

  setWarpBusy(true);
  setWarpLastTest(null);

  if (enabled) {
    // Save the preference immediately. Searches remain blocked
    // until the backend confirms that WARP is connected.
    updateSettings({ warpEnabled: true });

    setWarpStatus(current => ({
      ...current,
      enabled: true,
      starting: true,
      connected: false,
      message: "Starting Cloudflare WARP...",
    }));

    try {
      const status = await invoke<WarpStatus>("warp_start");

      setWarpStatus(status);

      if (status.connected) {
        setWarpLastTest(new Date().toLocaleTimeString());
      }
    } catch (error) {
      setWarpStatus(current => ({
        ...current,
        enabled: true,
        starting: false,
        connected: false,
        message: String(error),
      }));
    } finally {
      setWarpInitialised(true);
      setWarpBusy(false);
    }

    return;
  }

  // Disabling is an explicit choice to return to normal networking.
  updateSettings({ warpEnabled: false });

  setWarpStatus(current => ({
    ...current,
    enabled: false,
    starting: false,
    connected: false,
    message: "Disconnecting from Cloudflare WARP...",
  }));

  try {
    const status = await invoke<WarpStatus>("warp_stop");
    setWarpStatus(status);
  } catch (error) {
    setWarpStatus(current => ({
      ...current,
      enabled: false,
      starting: false,
      connected: false,
      message: `WARP was disabled in MIRU, but Aether reported: ${String(error)}`,
    }));
  } finally {
    setWarpBusy(false);
  }
}

async function testWarpConnection() {
  if (warpBusy || warpTesting) return;

  if (!settings.warpEnabled) {
    setWarpStatus(current => ({
      ...current,
      message: "Enable WARP before testing the connection.",
    }));
    return;
  }

  setWarpTesting(true);

  try {
    // The Rust command checks Cloudflare's trace endpoint through
    // the local SOCKS5 proxy and verifies warp=on.
    const status = await invoke<WarpStatus>("warp_status");

    setWarpStatus(status);
    setWarpLastTest(new Date().toLocaleTimeString());

    if (!status.connected) {
      setWarpStatus(current => ({
        ...current,
        enabled: true,
        connected: false,
        message: status.message ||
          "WARP could not be verified. Booru searches remain blocked.",
      }));
    }
  } catch (error) {
    setWarpStatus(current => ({
      ...current,
      enabled: true,
      connected: false,
      message: `WARP test failed: ${String(error)}`,
    }));
  } finally {
    setWarpTesting(false);
  }
}


  function addBlacklistedTag() {
    const tag = tagInput.trim().toLowerCase().replace(/\s+/g, "_");
    if (!tag) return;

    updateSettings({
      blacklistedTags: settings.blacklistedTags.includes(tag)
        ? settings.blacklistedTags
        : [...settings.blacklistedTags, tag],
    });

    setTagInput("");
  }

  function removeBlacklistedTag(tag: string) {
    updateSettings({
      blacklistedTags: settings.blacklistedTags.filter(item => item !== tag),
    });
  }

  function toggleSource(name: string) {
    setSettings(current => ({
      ...current,
      sources: {
        ...current.sources,
        [name]: !current.sources[name],
      },
    }));
  }

function toggleFavourite(post: BooruPost) {
  const key = postKey(post);
  const alreadySaved = favourites.includes(key);

  setFavourites(current =>
    alreadySaved
      ? current.filter(item => item !== key)
      : [...current, key]
  );

  setFavouritePosts(current =>
    alreadySaved
      ? current.filter(item => postKey(item) !== key)
      : [post, ...current.filter(item => postKey(item) !== key)]
  );
}

  function changeSource(value: string) {
    setSource(value);
    setPage(1);
    setShowFavourites(false);
  }

  function imageFor(post: BooruPost) {
    if (post.mediaKind === "gif" || post.mediaKind === "video") {
      return post.imageUrl;
    }

    if (settings.quality === "full") return post.imageUrl;
    if (settings.quality === "medium") return post.sampleUrl || post.imageUrl;

    return post.previewUrl || post.sampleUrl || post.imageUrl;
  }

  function closeViewer() {
    setSelected(null);
  }

  function moveViewer(direction: number) {
    if (!selected) return;

    const index = visiblePosts.findIndex(
      post => postKey(post) === postKey(selected)
    );

    const nextIndex = index + direction;

    if (nextIndex >= 0 && nextIndex < visiblePosts.length) {
      setSelected(visiblePosts[nextIndex]);
    }
  }

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (contextMenu && event.key === "Escape") {
        setContextMenu(null);
        return;
      }

      if (menuOpen) {
  if (event.key === "Escape") setMenuOpen(false);
  return;
}

      if (selected) {
        if (event.key === "Escape") closeViewer();
        if (event.key === "ArrowLeft") moveViewer(-1);
        if (event.key === "ArrowRight") moveViewer(1);
      } else if (settingsOpen && event.key === "Escape") {
        setSettingsOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selected, visiblePosts, settingsOpen, contextMenu, menuOpen]);

  const appClasses = [
    "app",
    settings.nightMode ? "night-mode" : "",
    settings.compactGallery ? "compact-gallery" : "",
    settings.reduceMotion ? "reduce-motion" : "",
  ].filter(Boolean).join(" ");

  const warpUiStatus =
  !warpInitialised
    ? "initialising"
    : warpBusy || warpTesting || warpStatus.starting
      ? "testing"
      : !settings.warpEnabled
        ? "idle"
        : warpStatus.connected
          ? "connected"
          : "error";

const warpUiLabel =
  warpUiStatus === "initialising"
    ? "Initialising"
    : warpUiStatus === "testing"
      ? "Connecting"
      : warpUiStatus === "idle"
        ? "Disabled"
        : warpUiStatus === "connected"
          ? "Connected"
          : "Disconnected";

const warpUiMessage =
  !warpInitialised
    ? "Restoring your saved WARP settings..."
    : !settings.warpEnabled
      ? "WARP is disabled. Booru searches use your normal connection."
      : warpStatus.message ||
        "WARP is not connected. Booru searches are blocked.";

  return (
    <main
    
      className={appClasses}
      
      style={{
        "--night-dim": `${settings.nightDim}%`,
        "--wallpaper-image": settings.wallpaperUrl
          ? `url("${settings.wallpaperUrl.replace(/["\\]/g, "")}")`
          : "none",
        "--wallpaper-dim": settings.wallpaperDim / 100,
        "--glass-blur": `${settings.glassBlur}px`,
      } as React.CSSProperties}
    >

<div
  className={`wallpaper-layer ${activeWallpaperLayer === "a" ? "active" : ""}`}
  style={{
    backgroundImage: wallpaperLayers.a
      ? `url("${wallpaperLayers.a}")`
      : "none",
  }}
/>

<div
  className={`wallpaper-layer ${activeWallpaperLayer === "b" ? "active" : ""}`}
  style={{
    backgroundImage: wallpaperLayers.b
      ? `url("${wallpaperLayers.b}")`
      : "none",
  }}
/>


<header className="topbar">
  <button
    className="menu-toggle"
    onClick={() => setMenuOpen(true)}
    aria-label="Open navigation"
    title="Navigation"
  >
    ☰
  </button>

  <button
    className="logo"
    onClick={() => {
      setSettingsOpen(false);
      setShowFavourites(false);
      setQuery("");
      setPage(1);
      setMenuOpen(false);
      setShowForYou(false);
      setShowDownloads(false);
    }}
  >
    miru<span>.</span>
  </button>

{!settingsOpen && !showDownloads && (
    <>

<div className="search tag-search">
  <span className="search-icon">⌕</span>

  <div className="search-tag-container">
{searchTags.map((tag, index) => (
  <span className="search-tag" key={`${tag}-${index}`}>
    <button
      className="search-tag-name"
      onClick={() => {
        removeSearchTag(index);
        setTagDraft(tag.replace(/_/g, " "));
        searchInputRef.current?.focus();
      }}
      title="Edit tag"
    >
      {tag}
    </button>

    <button
      className="search-tag-remove"
      onClick={() => removeSearchTag(index)}
      title={`Remove ${tag}`}
    >
      ×
    </button>
  </span>
))}

    <input
      ref={searchInputRef}
      value={tagDraft}
      onChange={event => {
        const value = event.target.value;

        if (value.includes(",")) {
          const parts = value.split(",");
          const completed = parts.slice(0, -1);
          const remaining = parts[parts.length - 1];

commitSearchTags(completed);
setTagDraft(remaining);
        } else {
          setTagDraft(value);
        }
      }}
      onKeyDown={event => {
        if (event.key === "Enter") {
          event.preventDefault();

          if (tagDraft.trim()) {
            commitSearchTag();
          } else {
            setSearchHistoryOpen(false);
            searchInputRef.current?.blur();
          }
        }

        if (
          event.key === "Backspace" &&
          !tagDraft &&
          searchTags.length > 0
        ) {
          removeSearchTag(searchTags.length - 1);
        }

        if (event.key === "Escape") {
          setSearchHistoryOpen(false);
        }
      }}
      onFocus={() => setSearchHistoryOpen(true)}
      placeholder={searchTags.length ? "Add another tag..." : "Search tags..."}
      spellCheck={false}
    />
  </div>

  {(searchTags.length > 0 || tagDraft) && (
    <button
      className="clear-search"
      onClick={() => {
        setSearchTags([]);
        setTagDraft("");
        setQuery("");
        setPage(1);
        searchInputRef.current?.focus();
      }}
      title="Clear search"
    >
      ×
    </button>
  )}

  {searchHistoryOpen && recentSearches.length > 0 && (
    <div className="search-history">
      <div className="search-history-heading">RECENT SEARCHES</div>

      {recentSearches.map(search => (
        <button
          key={search}
          onMouseDown={event => event.preventDefault()}
          onClick={() => {
            changeQuery(search);
            setShowForYou(false);
            setShowFavourites(false);
            setSearchHistoryOpen(false);
          }}
        >
          <span>↺</span>
          {search}
        </button>
      ))}
    </div>
  )}
</div>

    </>
  )}
</header>


{menuOpen && (
  <div
    className="navigation-backdrop"
    onClick={() => setMenuOpen(false)}
  >
    <aside
      className="navigation-drawer"
      onClick={event => event.stopPropagation()}
    >
      <div className="navigation-heading">
        <span>miru<span className="navigation-dot">.</span></span>
        <button
          onClick={() => setMenuOpen(false)}
          aria-label="Close navigation"
        >
          ×
        </button>
      </div>

      <div className="navigation-label">LIBRARY</div>


<button
  className={`navigation-item ${
    !settingsOpen && !showDownloads && !showFavourites && !showForYou ? "active" : ""
  }`}
  onClick={() => {
    setShowDownloads(false);
    setSettingsOpen(false);
    setShowFavourites(false);
    setShowForYou(false);
    setQuery("");
    setPage(1);
    setMenuOpen(false);
  }}
>
  <span>⌂</span>
  Home
</button>

<button
  className={`navigation-item ${showForYou ? "active" : ""}`}
  onClick={() => {
    setShowDownloads(false);
    setSettingsOpen(false);
    setShowFavourites(false);
    setShowForYou(true);
    setPage(1);
    setMenuOpen(false);
  }}
>
  <span>✦</span>
  For You
</button>

<button
  className={`navigation-item ${showFavourites ? "active" : ""}`}
  onClick={() => {
    setShowDownloads(false);
    setSettingsOpen(false);
    setShowForYou(false);
    setShowFavourites(true);
    setMenuOpen(false);
  }}
>
  <span>♥</span>
  Favourites
  <small>{favourites.length}</small>
</button>

      <button
        className={`navigation-item ${showDownloads ? "active" : ""}`}
        onClick={() => {
          setShowDownloads(true);
          setSettingsOpen(false);
          setMenuOpen(false);
        }}
      >
        <span>↓</span>
        Downloads
        {downloads.length > 0 && <small>{downloads.length}</small>}
      </button>

      <div className="navigation-label navigation-settings-label">
        PREFERENCES
      </div>

      <button
        className={`navigation-item ${settingsOpen ? "active" : ""}`}
        onClick={() => {
          setShowDownloads(false);
          setShowFavourites(false);
          setSettingsOpen(true);
          setMenuOpen(false);
        }}
      >
        <span>⚙</span>
        Settings
      </button>


      <div className="navigation-footer">
        <span className="navigation-footer-logo">miru.</span>
        <span>v1.0.0b · u can haz a waifu</span>
      </div>
    </aside>
  </div>
)}




{showDownloads ? (
  <section className="downloads-page">
    <div className="downloads-main">
      <div className="downloads-page-heading">
        <div>
          <span className="settings-eyebrow">YOUR LIBRARY</span>
          <h1>Downloads</h1>
          <p>Your saved artwork and media, all in one place.</p>
        </div>

        <div className="downloads-actions">
          <span>{downloads.length} files</span>
{downloads.some(item =>
  item.status === "Saved" || item.status === "Uploaded"
) && (
<button
  onClick={() =>
    setDownloads(current =>
      current.filter(item =>
        item.status !== "Saved" && item.status !== "Uploaded"
      )
    )
  }
>
  Clear completed
</button>
          )}
        </div>
      </div>

      {downloads.length === 0 ? (
        <div className="downloads-empty">
          <span>↓</span>
          <h2>Nothing here yet</h2>
          <p>Save something from the gallery and it'll appear here.</p>
        </div>
      ) : (
        <div className="downloads-list">
          {downloads.map((download, index) => {
            const progress = download.totalBytes
              ? Math.min(
                  100,
                  (download.downloadedBytes / download.totalBytes) * 100
                )
              : 0;

const complete =
  download.status === "Saved" || download.status === "Uploaded";
const uploaded = download.status === "Uploaded";
const uploading = download.status === "Uploading";
const failed = download.status.startsWith("Failed");

            return (
              <article
                className="downloads-card"
                key={`${download.path}-${index}`}
              >
                <div className="downloads-thumbnail">
                  <img
                    src={download.previewUrl}
                    alt=""
                    loading="lazy"
                  />
                </div>

                <div className="downloads-details">
                  <div className="downloads-file-heading">
                    <div>
                      <h3>{download.name}</h3>
                      <span>
                        {download.source} · {download.fileType}
                      </span>
                    </div>

                    <span
                      className={`downloads-status ${
                        complete ? "complete" : failed ? "failed" : "active"
                      }`}
                    >
                      {uploaded ? "Uploaded" : complete ? "Saved" : failed ? "Failed" : uploading ? "Uploading" : "Downloading"}
                    </span>
                  </div>

                  <div className="downloads-progress-info">
                    <span>
                      {formatBytes(download.downloadedBytes)}
                      {download.totalBytes
                        ? ` / ${formatBytes(download.totalBytes)}`
                        : " downloaded"}
                    </span>

                    <span>
                      {complete
                        ? "100%"
                        : download.totalBytes
                          ? `${Math.round(progress)}%`
                          : "Preparing..."}
                    </span>
                  </div>

                  <div className="downloads-progress">
                    <div
                      className={
                        `downloads-progress-fill ${
                          failed ? "failed" : complete ? "complete" : ""
                        }`
                      }
                      style={{
                        width: complete ? "100%" : `${progress}%`,
                      }}
                    />
                  </div>

<div className="downloads-location">
  <span>↳</span>
  <span title={download.destination || download.path}>
    {download.destination || download.path}
  </span>
</div>

                  {failed && (
                    <p className="downloads-error">{download.status}</p>
                  )}
                </div>

                <button
                  className="downloads-remove"
                  title="Remove from list"
                  onClick={() =>
                    setDownloads(current =>
                      current.filter((_, i) => i !== index)
                    )
                  }
                >
                  ×
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  </section>
) : settingsOpen ? (
  <section className="settings-page">
          <aside className="settings-sidebar">
            <div className="settings-sidebar-heading">
              <span>YOUR PREFERENCES</span>
            </div>

            <button
              className={settingsSection === "appearance" ? "selected" : ""}
              onClick={() => setSettingsSection("appearance")}
            >
              <span>◐</span>
              Appearance
            </button>

            <button
              className={settingsSection === "sources" ? "selected" : ""}
              onClick={() => setSettingsSection("sources")}
            >
              <span>◎</span>
              Sources
            </button>

            <button
              className={settingsSection === "content" ? "selected" : ""}
              onClick={() => setSettingsSection("content")}
            >
              <span>◈</span>
              Content
            </button>

            <button
  className={settingsSection === "integrations" ? "selected" : ""}
  onClick={() => setSettingsSection("integrations")}
>
  <span>⌘</span>
  Integrations
</button>

            <div className="settings-sidebar-footer">
              MIRU · Preferences
            </div>
          </aside>

          <div className="settings-main">
            {settingsSection === "appearance" && (
              <>
                <div className="settings-page-heading">
                  <span className="settings-eyebrow">PERSONALISE MIRU</span>
                  <h1>Appearance</h1>
                  <p>Make MIRU feel right at home.</p>
                </div>

               <section className="settings-card wallpaper-settings">
  <div className="settings-card-heading">
    <div>
      <h2>Background</h2>
      <p>Choose your own image, or let MIRU handle it.</p>
    </div>
  </div>

  <label className="wallpaper-label">
    Image URL

    <input
      className="wallpaper-url-input"
      value={settings.wallpaperUrl}
      onChange={event =>
        updateSettings({ wallpaperUrl: event.target.value })
      }
      placeholder="Paste an image URL, or leave empty for automatic..."
    />
  </label>

  <div className="wallpaper-preview">
    {settings.wallpaperUrl.trim() ? (
      <img
        src={settings.wallpaperUrl}
        alt="Custom wallpaper preview"
      />
    ) : (
      <img
        src={
          activeWallpaperLayer === "a"
            ? wallpaperLayers.a
            : wallpaperLayers.b
        }
        alt="Automatic wallpaper preview"
      />
    )}

    <span>
      {settings.wallpaperUrl.trim()
        ? "CUSTOM BACKGROUND"
        : "AUTOMATIC BACKGROUND"}
    </span>
  </div>
</section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Image quality</h2>
                      <p>Choose how images are loaded in the gallery.</p>
                    </div>
                  </div>

                  <div className="quality-options">
                    {([
                      ["full", "Full", "Original quality"],
                      ["medium", "Medium", "Balanced"],
                      ["low", "Low", "Faster loading"],
                    ] as const).map(([value, label, description]) => (
                      <button
                        key={value}
                        className={settings.quality === value ? "chosen" : ""}
                        onClick={() => updateSettings({ quality: value })}
                      >
                        <span className="quality-radio">
                          {settings.quality === value ? "●" : "○"}
                        </span>
                        <strong>{label}</strong>
                        <small>{description}</small>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Search cache</h2>
                      <p>
                        Keep previous search results locally so revisiting
                        pages doesn't send another request.
                      </p>
                    </div>
                  </div>

                  <div className="cache-size-options">
                    {[0, 128, 256, 512, 1024, 2048].map(size => (
                      <button
                        key={size}
                        className={settings.cacheSizeMb === size ? "chosen" : ""}
                        onClick={() => updateSettings({ cacheSizeMb: size })}
                      >
                        {size === 0
                          ? "Off"
                          : size >= 1024
                            ? `${size / 1024} GB`
                            : `${size} MB`}
                      </button>
                    ))}
                  </div>

                  <div className="cache-description">
                    {settings.cacheSizeMb === 0
                      ? "Caching disabled. Existing cached results will be cleared."
                      : `Maximum cache size: ${
                          settings.cacheSizeMb >= 1024
                            ? `${settings.cacheSizeMb / 1024} GB`
                            : `${settings.cacheSizeMb} MB`
                        }. Oldest results are removed automatically.`}
                  </div>
                </section>

                <section className="settings-card">
                  <div className="settings-card-heading">
                    <div>
                      <h2>Night mode</h2>
                      <p>Dim artwork while keeping the interface readable.</p>
                    </div>

                    <label className="miru-switch">
                      <input
                        type="checkbox"
                        checked={settings.nightMode}
                        onChange={event =>
                          updateSettings({ nightMode: event.target.checked })
                        }
                      />
                      <span />
                    </label>
                  </div>

                  {settings.nightMode && (
                    <div className="range-setting">
                      <div>
                        <span>Image dimming</span>
                        <strong>{settings.nightDim}%</strong>
                      </div>

                      <input
                        type="range"
                        min="10"
                        max="85"
                        step="5"
                        value={settings.nightDim}
                        onChange={event =>
                          updateSettings({
                            nightDim: Number(event.target.value),
                          })
                        }
                      />

                      <div className="range-labels">
                        <span>Subtle</span>
                        <span>Very dark</span>
                      </div>
                    </div>
                  )}
                </section>

                <section className="settings-card">
                  <h2>Gallery</h2>
                  <p>Fine-tune how posts appear.</p>

                  <SettingRow
                    title="Compact gallery"
                    description="Fit more images into each row."
                    checked={settings.compactGallery}
                    onChange={value =>
                      updateSettings({ compactGallery: value })
                    }
                  />

                  <SettingRow
                    title="Show source labels"
                    description="Display the booru name on each post."
                    checked={settings.showSource}
                    onChange={value =>
                      updateSettings({ showSource: value })
                    }
                  />

                  <SettingRow
                    title="Reduce motion"
                    description="Disable hover animations and transitions."
                    checked={settings.reduceMotion}
                    onChange={value =>
                      updateSettings({ reduceMotion: value })
                    }
                  />
                </section>
              </>
            )}

            {settingsSection === "sources" && (
              <>
                <div className="settings-page-heading">
                  <span className="settings-eyebrow">YOUR BOORUS</span>
                  <h1>Sources</h1>
                  <p>Choose which websites MIRU searches.</p>
                </div>

                <section className="settings-card">
                  <div className="source-actions">
                    <h2>Connected sources</h2>

                    <div>
                      <button
                        onClick={() =>
                          updateSettings({
                            sources: Object.fromEntries(
                              SOURCES.map(s => [s, true])
                            ),
                          })
                        }
                      >
                        Enable all
                      </button>

                      <button
                        onClick={() =>
                          updateSettings({
                            sources: Object.fromEntries(
                              SOURCES.map(s => [s, false])
                            ),
                          })
                        }
                      >
                        Disable all
                      </button>
                    </div>
                  </div>

                  {SOURCES.map(name => (
                    <SettingRow
                      key={name}
                      title={name}
                      description={
                        settings.sources[name]
                          ? "Included in searches"
                          : "Excluded from searches"
                      }
                      checked={settings.sources[name] ?? true}
                      onChange={() => toggleSource(name)}
                    />
                  ))}
                </section>
              </>
            )}

            {settingsSection === "content" && (
              <>
                <div className="settings-page-heading">
                  <span className="settings-eyebrow">CONTENT PREFERENCES</span>
                  <h1>Content</h1>
                  <p>Control what MIRU is allowed to display.</p>
                </div>

                <section className="settings-card">
                  <h2>Rating preferences</h2>
                  <p>
                    Keep adult content disabled unless you explicitly enable it.
                  </p>

                  <SettingRow
                    title="Enable NSFW posts"
                    description="Allow adult-rated content in search results."
                    checked={settings.nsfw}
                    onChange={value => {
                      if (value) setNsfwPrompt(true);
                      else updateSettings({ nsfw: false });
                    }}
                  />

                  {settings.nsfw && (
                    <div className="content-warning">
                      Adult content is enabled. Source rating systems may
                      differ, so some posts may not be classified consistently.
                    </div>
                  )}
                </section>

                <section className="settings-card">
                  <h2>Tag blacklist</h2>
                  <p>Posts containing these tags will be hidden from your gallery.</p>

                  <div className="blacklist-input">
                    <input
                      value={tagInput}
                      onChange={event => setTagInput(event.target.value)}
                      onKeyDown={event => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addBlacklistedTag();
                        }
                      }}
                      placeholder="Add a tag..."
                    />

                    <button
                      disabled={!tagInput.trim()}
                      onClick={addBlacklistedTag}
                    >
                      Add
                    </button>
                  </div>

                  <div className="blacklist-tags">
                    {settings.blacklistedTags.map(tag => (
                      <span className="blacklist-tag" key={tag}>
                        {tag}
                        <button onClick={() => removeBlacklistedTag(tag)}>
                          ×
                        </button>
                      </span>
                    ))}
                  </div>

                  {settings.blacklistedTags.length === 0 && (
                    <small className="blacklist-empty">No tags blocked.</small>
                  )}
                </section>
              </>
            )}
            {settingsSection === "integrations" && (
  <>
    <div className="settings-page-heading">
      <span className="settings-eyebrow">CONNECT YOUR SERVICES</span>
      <h1>Integrations</h1>
      <p>Connect MIRU to the services you already use.</p>
    </div>

    <section className="settings-card">
      <div className="settings-card-heading">
        <div>
          <h2>☁ PhotoPrism</h2>
          <p>
            Send your favourite discoveries straight to your personal
            PhotoPrism library.
          </p>
        </div>

        <span className={`photoprism-status ${photoPrismStatus}`}>
          {photoPrismStatus === "connected"
            ? "Connected"
            : photoPrismStatus === "testing"
              ? "Connecting"
              : photoPrismStatus === "error"
                ? "Connection failed"
                : "Not tested"}
        </span>
      </div>

      <label className="wallpaper-label">
        Server URL
        <input
          className="wallpaper-url-input"
          value={settings.photoPrismUrl}
          onChange={event => {
            updateSettings({ photoPrismUrl: event.target.value });
            setPhotoPrismStatus("idle");
            setPhotoPrismMessage("");
          }}
          placeholder="https://photos.example.com"
          spellCheck={false}
        />
      </label>

      <label className="wallpaper-label">
        Username
        <input
          className="wallpaper-url-input"
          value={settings.photoPrismUsername}
          onChange={event => {
            updateSettings({ photoPrismUsername: event.target.value });
            setPhotoPrismStatus("idle");
            setPhotoPrismMessage("");
          }}
          placeholder="admin"
          autoComplete="username"
        />
      </label>

      <label className="wallpaper-label">
        App password
        <input
          className="wallpaper-url-input"
          type="password"
          value={photoPrismPassword}
          onChange={event => {
            setPhotoPrismPassword(event.target.value);
            setPhotoPrismStatus("idle");
            setPhotoPrismMessage("");
            setPhotoPrismPasswordSaved(false);
          }}
          placeholder="Enter your PhotoPrism app password"
          autoComplete="new-password"
        />
      </label>

      {photoPrismMessage && (
        <div className={`photoprism-message ${photoPrismStatus}`}>
          {photoPrismMessage}
        </div>
      )}

    <div className="source-actions">
  <span>
    <small>
      {photoPrismPasswordSaved
        ? "✓ App password saved securely."
        : "Your app password is stored securely in your system keyring."}
    </small>
  </span>

  <div>
    <button
      onClick={() => void testPhotoPrismConnection()}
      disabled={photoPrismStatus === "testing"}
    >
      Test
    </button>

    <button
      onClick={() => void savePhotoPrismConnection()}
      disabled={photoPrismStatus === "testing" || !photoPrismPassword.trim()}
    >
      Save connection
    </button>
  </div>
</div>
    </section>

<section className="settings-card">
  <div className="settings-card-heading">
    <div>
      <h2>☁ Cloudflare WARP</h2>
      <p>
        Route MIRU's booru searches through an encrypted
        Cloudflare WARP tunnel.
      </p>
    </div>

    <span className={`photoprism-status ${warpUiStatus}`}>
      {warpUiLabel}
    </span>
  </div>

  <SettingRow
    title="Use WARP for booru searches"
    description={
      settings.warpEnabled
        ? "Booru API requests must use the WARP tunnel."
        : "Booru searches currently use your normal connection."
    }
    checked={settings.warpEnabled}
    disabled={
      !warpInitialised ||
      warpBusy ||
      warpStatus.starting
    }
    onChange={value => {
      void changeWarpEnabled(value);
    }}
  />

  <div className={`photoprism-message ${warpUiStatus}`}>
    {warpUiMessage}
  </div>

  <div className="source-actions">
    <small>
      {warpLastTest
        ? `Last tested at ${warpLastTest}`
        : "Test the tunnel to verify Cloudflare reports warp=on."}
    </small>

    <div>
      <button
        onClick={() => void testWarpConnection()}
        disabled={
          !warpInitialised ||
          warpBusy ||
          warpTesting
        }
      >
        {warpTesting ? "Testing..." : "Test WARP"}
      </button>
    </div>
  </div>

  <div className="cache-description">
    <div>
      Protocol: <strong>MASQUE</strong>
    </div>

    <div>
      Proxy endpoint: <strong>127.0.0.1:1819</strong>
    </div>

    <div>
      Routing: <strong>Booru API requests only</strong>
    </div>

    <div>
      Tunnel verification:{" "}
      <strong>
        {warpStatus.connected
          ? "Cloudflare warp=on confirmed"
          : "Not verified"}
      </strong>
    </div>

    <div>
      WARP identity: <strong>Stored locally by MIRU</strong>
    </div>
  </div>

  {warpStatus.lastLog && (
    <details className="cache-description">
      <summary>Latest Aether output</summary>
      <p>{warpStatus.lastLog}</p>
    </details>
  )}
</section>

  </>
)}
          </div>
        </section>
      ) : (
        <>
          <nav className="source-bar">
            <button
              className={source === "All" ? "source active" : "source"}
              onClick={() => changeSource("All")}
            >
              All
            </button>

            {SOURCES.filter(name => settings.sources[name]).map(name => (
              <button
                key={name}
                className={source === name ? "source active" : "source"}
                onClick={() => changeSource(name)}
              >
                {name}
              </button>
            ))}
          </nav>

          {errors.length > 0 && (
            <div className="errors">
              {errors.map((error, i) => (
                <span key={i}>{error}</span>
              ))}
            </div>
          )}

          {loading && posts.length === 0 && (
            <div className="loading">
              <span className="spinner" />
            </div>
          )}

          {!loading && visiblePosts.length === 0 && (
<div className="empty">
  {showFavourites
    ? "No favourites saved yet."
: showForYou
  ? recommendationQueries.length > 0
    ? "Couldn't find anything from your search interests."
    : "Search for a few things first. MIRU will learn what you like."
      : query
        ? "Nothing found. Try another search."
        : "Nothing here yet. Search for something."}
</div>
          )}

          <section className="gallery">
            {visiblePosts.map(post => {
              const key = postKey(post);
              const isFavourite = favourites.includes(key);

              return (
                <article
                  className="post"
                  key={key}
                  onContextMenu={event => openContextMenu(event, post)}
                >
                  <button
                    className="post-image"
                    onClick={() => setSelected(post)}
                  >
                    <GalleryMedia
                      post={post}
                      src={imageFor(post)}
                      alt={post.tags.slice(0, 5).join(", ")}
                    />

                    <div className="post-badges">
                      {getResolution(post) && (
                        <span className={`post-badge resolution-${getResolution(post)?.toLowerCase()}`}>
                          {getResolution(post)}
                        </span>
                      )}

                      <span className="post-badge media-badge">
                        {getMediaBadge(post)}
                      </span>
                    </div>
                  </button>

                  {settings.showSource && (
                    <span className="post-source">{post.source}</span>
                  )}

                  <button
                    className={`post-heart ${isFavourite ? "saved" : ""}`}
                    onClick={() => toggleFavourite(post)}
                    title="Favourite"
                  >
                    ♥
                  </button>
                </article>
              );
            })}
          </section>

            {!showFavourites && posts.length > 0 && (
            <footer className="pagination">
              <button
                disabled={page <= 1 || loading}
                onClick={() =>
                  setPage(current => Math.max(1, current - 1))
                }
              >
                ←
              </button>

              <span>{page}</span>

              <button
                disabled={loading || posts.length < 30}
                onClick={() => setPage(current => current + 1)}
              >
                →
              </button>
            </footer>
          )}
        </>
      )}

      {selected && (
        <div className="viewer" onClick={closeViewer}>
          <button className="viewer-close" onClick={closeViewer}>×</button>

          <button
            className="viewer-arrow left"
            onClick={event => {
              event.stopPropagation();
              moveViewer(-1);
            }}
          >
            ‹
          </button>

          <div
            className="viewer-content"
            onClick={event => event.stopPropagation()}
          >
            {selected.mediaKind === "video" ? (
              <video
                src={selected.imageUrl}
                controls
                autoPlay
                playsInline
              />
            ) : (
              <img
                src={selected.imageUrl}
                alt={selected.tags.join(", ")}
              />
            )}

            <div className="viewer-info">
              <div className="viewer-tags">
                {selected.tags.slice(0, 30).map(tag => (
                  <button
                    key={tag}
                    onClick={() => {
                      changeQuery(tag);
                      setShowFavourites(false);
                      closeViewer();
                      setPage(1);
                    }}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <div className="viewer-bottom">
                <span>
                  {selected.source} · {selected.width || "?"} × {selected.height || "?"}
                </span>

                <div>
                  <button
                    onClick={() => toggleFavourite(selected)}
                    className={
                      favourites.includes(postKey(selected)) ? "saved" : ""
                    }
                  >
                    ♥
                  </button>

                  <a
                    href={selected.postUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View post ↗
                  </a>
                </div>
              </div>
            </div>
          </div>

          <button
            className="viewer-arrow right"
            onClick={event => {
              event.stopPropagation();
              moveViewer(1);
            }}
          >
            ›
          </button>
        </div>
      )}

      {contextMenu && (
        <div
          className="context-backdrop"
          onClick={() => setContextMenu(null)}
          onContextMenu={event => {
            event.preventDefault();
            setContextMenu(null);
          }}
        >
          <div
            className="context-menu"
            style={{
              left: contextMenu.x,
              top: contextMenu.y,
            }}
            onClick={event => event.stopPropagation()}
          >
            <div className="context-preview">
              <img
                src={contextMenu.post.previewUrl || contextMenu.post.imageUrl}
                alt=""
              />

              <div>
                <strong>{contextMenu.post.source}</strong>
                <small>Post #{contextMenu.post.id}</small>
              </div>
            </div>

            <div className="context-divider" />

            <button
              onClick={() => {
                void saveImage(contextMenu.post);
                setContextMenu(null);
              }}
            >
              <span>↓</span>
              Save image
              <small>Download</small>
            </button>

            <button
  onClick={() => {
    void addToPhotoPrism(contextMenu.post);
    setContextMenu(null);
  }}
>
  <span>☁</span>
  Add to PhotoPrism
  <small>Upload original</small>
</button>

            <button
              onClick={() => {
                toggleFavourite(contextMenu.post);
                setContextMenu(null);
              }}
            >
              <span>♥</span>
              {favourites.includes(postKey(contextMenu.post))
                ? "Remove favourite"
                : "Add to favourites"}
            </button>

            <button
              onClick={() => {
                window.open(
                  contextMenu.post.imageUrl,
                  "_blank",
                  "noopener,noreferrer"
                );
                setContextMenu(null);
              }}
            >
              <span>↗</span>
              Open full image
            </button>

            <button
              onClick={() => {
                window.open(
                  contextMenu.post.postUrl,
                  "_blank",
                  "noopener,noreferrer"
                );
                setContextMenu(null);
              }}
            >
              <span>◉</span>
              View original post
            </button>

            <button
              onClick={() => {
                navigator.clipboard.writeText(contextMenu.post.imageUrl);
                setContextMenu(null);
              }}
            >
              <span>▣</span>
              Copy image URL
            </button>

            <div className="context-divider" />

            <button
              className="context-danger"
              onClick={() => hidePost(contextMenu.post)}
            >
              <span>⊘</span>
              Hide this post
            </button>
          </div>
        </div>
      )}

      {nsfwPrompt && (
        <div className="settings-backdrop warning-backdrop">
          <section className="warning-panel">
            <h2>Adults only</h2>

            <p>
              Enabling this setting may show sexually explicit or adult content.
              Only continue if you are at least 18 years old and legally
              permitted to view this material where you live.
            </p>

            <div className="warning-actions">
              <button onClick={() => setNsfwPrompt(false)}>
                Cancel
              </button>

              <button
                className="confirm"
                onClick={() => {
                  updateSettings({ nsfw: true });
                  setNsfwPrompt(false);
                }}
              >
                I am 18 or older
              </button>

              
            </div>
          </section>
        </div>

        
      )}

      <DownloadToast
  downloads={downloads}
  onOpen={() => {
    setShowDownloads(true);
    setSettingsOpen(false);
    setShowFavourites(false);
    setShowForYou(false);
  }}
  onDismiss={path =>
    setDownloads(current => current.filter(item => item.path !== path))
  }
/>
    </main>
  );
}



function DownloadToast({
  downloads,
  onOpen,
  onDismiss,
}: {
  downloads: Download[];
  onOpen: () => void;
  onDismiss: (path: string) => void;
}) {
const visibleDownloads = downloads
  .filter(item =>
    item.status === "Downloading" ||
    item.status === "Saved" ||
    item.status === "Uploading" ||
    item.status === "Uploaded" ||
    item.status.startsWith("Failed")
  )
  .slice(0, 3);

  if (visibleDownloads.length === 0) return null;

  return (
    <div className="download-toasts">
      {visibleDownloads.map(download => (
        <DownloadToastItem
          key={download.path}
          download={download}
          onOpen={onOpen}
          onDismiss={onDismiss}
        />
      ))}
    </div>
  );
}

function DownloadToastItem({
  download,
  onOpen,
  onDismiss,
}: {
  download: Download;
  onOpen: () => void;
  onDismiss: (path: string) => void;
}) {
  const [exiting, setExiting] = useState(false);

const uploaded = download.status === "Uploaded";
const uploading = download.status === "Uploading";
const complete = download.status === "Saved" || uploaded;
const failed = download.status.startsWith("Failed");

  useEffect(() => {
    if (!complete && !failed) return;

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, 4500);

    const dismissTimer = window.setTimeout(() => {
      onDismiss(download.path);
    }, 5000);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(dismissTimer);
    };
  }, [complete, failed, download.path, onDismiss]);

  const progress = download.totalBytes
    ? Math.min(100, (download.downloadedBytes / download.totalBytes) * 100)
    : 0;

  return (
    <article className={`download-toast ${exiting ? "exiting" : ""}`}>
      <img src={download.previewUrl} alt="" />

      <div className="download-toast-info">
        <strong>{download.name}</strong>

<span>
  {uploaded
    ? "Added to PhotoPrism"
    : complete
      ? "Download complete"
      : failed
        ? download.destination === "PhotoPrism"
          ? "PhotoPrism upload failed"
          : "Download failed"
        : uploading
          ? "Uploading to PhotoPrism..."
          : download.totalBytes
            ? `${Math.round(progress)}% downloaded`
            : "Downloading..."}
</span>

        <div className="download-toast-progress">
          <div
            className={complete ? "complete" : failed ? "failed" : ""}
            style={{ width: complete ? "100%" : `${progress}%` }}
          />
        </div>
      </div>

      <button
        className="download-toast-action"
        onClick={() => {
          if (complete || failed) onDismiss(download.path);
          else onOpen();
        }}
        title={complete || failed ? "Dismiss" : "Open downloads"}
      >
        {complete ? "✓" : failed ? "×" : "↗"}
      </button>
    </article>
  );
}



function getResolution(post: BooruPost) {
  const largest = Math.max(post.width || 0, post.height || 0);

  if (!largest) return null;
  if (largest >= 3840) return "4K";
  if (largest >= 2560) return "2K";
  if (largest >= 1920) return "1080p";
  return "LOW";
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";

  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );

  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function getMediaBadge(post: BooruPost) {
  if (post.fileType && post.fileType !== "IMAGE") {
    return post.fileType.toUpperCase();
  }

  if (post.mediaKind === "gif") return "GIF";
  if (post.mediaKind === "video") return "VIDEO";

  return "IMAGE";
}




function GalleryMedia({ post, src }: { post: BooruPost; src: string }) {
  const [hovered, setHovered] = useState(false);
  const [progress, setProgress] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);

  const isVideo = post.mediaKind === "video";
  const isGif = post.mediaKind === "gif";
  const isAnimated = isVideo || isGif;

  const preview = post.previewUrl || post.sampleUrl || src;

  useEffect(() => {
    setHovered(false);
    setProgress(0);
    setVideoFailed(false);
  }, [post.id, post.imageUrl]);

 
return (
  <div
    className={`gallery-media ${isAnimated ? "gallery-media-animated" : ""}`}
    onMouseEnter={() => {
      if (isAnimated) {
        setVideoFailed(false);
        setHovered(true);
      }
    }}
    onMouseLeave={() => {
      setHovered(false);
      setProgress(0);
    }}
  >
    {isVideo ? (
      <>
        <img
          className="gallery-image"
          src={preview}
          loading="lazy"
          decoding="async"
          alt=""
        />

        {hovered && !videoFailed && (
          <video
            key={`${post.id}-${post.imageUrl}`}
            className="gallery-image gallery-video-overlay"
            src={post.imageUrl}
            autoPlay
            muted
            loop
            playsInline
            preload="none"
            onTimeUpdate={(event) => {
              const video = event.currentTarget;

              if (video.duration && Number.isFinite(video.duration)) {
                setProgress((video.currentTime / video.duration) * 100);
              }
            }}
            onError={() => setVideoFailed(true)}
          />
        )}
      </>
    ) : isGif ? (
      <img
        className="gallery-image"
        src={hovered ? post.imageUrl : preview}
        loading="lazy"
        decoding="async"
        alt=""
      />
    ) : (
      <GalleryImage
        src={src}
        alt=""
        width={post.width}
        height={post.height}
      />
    )}

    {isVideo && hovered && videoFailed && (
      <span className="video-error">Video unavailable</span>
    )}

    {isVideo && hovered && !videoFailed && (
      <div className="media-progress">
        <div
          className="media-progress-fill"
          style={{ width: `${progress}%` }}
        />
      </div>
    )}

    {isGif && hovered && (
      <div className="media-progress gif-progress">
        <div className="media-progress-fill" />
      </div>
    )}
  </div>
);

}



function GalleryImage({
  src,
  alt,
  width,
  height,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);

    const image = imageRef.current;

    if (image?.complete) {
      if (image.naturalWidth > 0) {
        setLoaded(true);
      } else {
        setFailed(true);
      }
    }
  }, [src]);

  return (
    <div
      className={`gallery-image-frame ${loaded ? "image-loaded" : ""} ${
        failed ? "image-failed" : ""
      }`}
      style={{
        aspectRatio:
          width > 0 && height > 0 ? `${width} / ${height}` : "1 / 1",
      }}
    >
      {!loaded && !failed && (
        <img className="image-loading" src="/loading.webp" alt="" />
      )}

      {!failed && (
        <img
          ref={imageRef}
          className="gallery-image"
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}

      {failed && <span className="image-error">Image unavailable</span>}
    </div>
  );
}



function SettingRow({
  title,
  description,
  checked,
  onChange,
  disabled = false,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="setting-row">
      <div>
        <strong>{title}</strong>
        <small>{description}</small>
      </div>

      <label className="miru-switch">
<input
  type="checkbox"
  checked={checked}
  disabled={disabled}
          onChange={event => onChange(event.target.checked)}
        />
        <span />
      </label>
    </div>
  );
}