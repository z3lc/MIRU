
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import logoUrl from "../assets/logo.png";
import type { BooruPost } from "./booru";
import { useBooruSearch } from "./hooks/useBooruSearch";
import { useSettings } from "./hooks/useSettings";
import { useFavourites } from "./hooks/useFavourites";
import { useSaved } from "./hooks/useSaved";
import { useDownloads } from "./hooks/useDownloads";
import { useMediaActions } from "./features/downloads/useMediaActions";
import { usePhotoPrism } from "./features/photoprism/usePhotoPrism";
import { useSearchTags } from "./hooks/useSearchTags";
import { useGalleryPosts } from "./hooks/useGalleryPosts";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useSettingsActions } from "./hooks/useSettingsActions";
import { useGalleryController } from "./hooks/useGalleryController";
import { useWallpaper } from "./hooks/useWallpaper";
import { getImageForPost, imageReferrerPolicy, localFavouriteMediaUrl, postKey } from "./lib/media";
import type { SettingsSection } from "./types/settings";
import "./style.css";
import { useWarp } from "./features/warp/useWarp";
import { useWireGuard } from "./features/wireguard/useWireGuard";
import { GalleryPage } from "./components/GalleryPage";
import { ImageViewer } from "./components/ImageViewer";
import { ContextMenu } from "./components/ContextMenu";
import { NavigationDrawer } from "./components/NavigationDrawer";
import { SearchBar } from "./components/SearchBar";
import { DownloadsPage } from "./features/downloads/DownloadsPage";
import { DownloadToast } from "./components/DownloadToast";
import { SystemToast } from "./components/SystemToast";
import { notifyToast } from "./lib/toast";
import { MiruServerSettings } from "./settings/MiruServerSettings";
import { useMiruServer } from "./hooks/useMiruServer";
import { AppearanceSettings } from "./settings/AppearanceSettings";
import { SourcesSettings } from "./settings/SourcesSettings";
import { ContentSettings } from "./settings/ContentSettings";
import { PhotoPrismSettings } from "./settings/PhotoPrismSettings";
import { WarpSettings } from "./settings/WarpSettings";
import { WireGuardSettings } from "./settings/WireGuardSettings";
import { SettingsLayout } from "./settings/SettingsLayout";
import { AutomaticWallpaperMenu } from "./components/AutomaticWallpaperMenu";
import { DeveloperSettings } from "./settings/DeveloperSettings";
import { UpdateSettings } from "./settings/UpdateSettings";
import { useLongPress } from "./hooks/useLongPress";
import { useSearchTabs } from "./hooks/useSearchTabs";
import { useFollowing, primaryArtist } from "./hooks/useFollowing";
import { ReverseImageSearchPage } from "./features/reverseSearch/ReverseImageSearchPage";
import { SecuritySettings } from "./settings/SecuritySettings";
import { PinGate } from "./components/PinGate";

function AppContent() {
  const { downloads, setDownloads, toastDownloads, dismissToast } = useDownloads();
  const [showDownloads, setShowDownloads] = useState(false);
  const [tagInput, setTagInput] = useState("");

  const { settings, setSettings, updateSettings } = useSettings();
  const [selected, setSelected] = useState<BooruPost | null>(null);
  const clearSelectionForSearch = useCallback(() => setSelected(null), []);
  const { warpStatus, warpInitialised, warpBusy, warpTesting, warpLastTest, changeWarpEnabled, testWarpConnection } = useWarp(settings, updateSettings);
  const wireguard = useWireGuard(settings, updateSettings);
  const networkInitialised = warpInitialised && wireguard.initialised;
  const following = useFollowing();
  const search = useBooruSearch(settings, networkInitialised, warpStatus.connected, following.followedArtists, clearSelectionForSearch);
  const { query, setQuery, source, selectSource, availableSources, booruConfigs, posts, setPosts, errors, loading, page, setPage,
    showForYou, setShowForYou, showFollowing, setShowFollowing, openForYou, openFollowing, resetSearch, recentSearches, removeRecentSearch, recommendationQueries, submitSearch, validationMessage, restoreSession } = search;
  const { searchTags, setSearchTags, tagDraft, setTagDraft, searchInputRef, commitSearchTags, commitSearchTag, removeSearchTag, changeQuery } = useSearchTags(setQuery, setPage);
  const searchTabs = useSearchTabs();
  function handleSubmitSearch(value?: string) {
    const nextQuery = changeQuery(value ?? query);
    submitSearch(nextQuery);
    if (searchTabs.activeTabId) {
      searchTabs.updateActiveTab({
        query: nextQuery,
        searchTags: nextQuery.split(/[\s,]+/).filter(Boolean),
        tagDraft: "",
        source,
        page: 1,
      });
    }
  }
  const { password: photoPrismPassword, setPassword: setPhotoPrismPassword, status: photoPrismStatus, setStatus: setPhotoPrismStatus, passwordSaved: photoPrismPasswordSaved, setPasswordSaved: setPhotoPrismPasswordSaved, message: photoPrismMessage, setMessage: setPhotoPrismMessage, testConnection: testPhotoPrismConnection, saveConnection: savePhotoPrismConnection } = usePhotoPrism(settings);
  const [searchHistoryOpen, setSearchHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>("appearance");
  const [nsfwPrompt, setNsfwPrompt] = useState(false);
  const onServerUnavailable = useCallback((message: string) => notifyToast(message, { title: "MIRU Server", tone: "warning" }), []);
  const miruServer = useMiruServer(onServerUnavailable);

  const { favouritePosts, favourites, offlineFavourites, toggleFavourite } = useFavourites();
  const { saved, toggleSaved, markSaved } = useSaved();
  const markSuccessfulMedia = useCallback((post: BooruPost) => {
    markSaved(post);
    if (settings.autoFavouriteDownloaded && !favourites.includes(`${post.source}:${post.id}`)) toggleFavourite(post);
  }, [markSaved, settings.autoFavouriteDownloaded, favourites, toggleFavourite]);
  const toggleSavedWithAutomation = useCallback((post: BooruPost) => {
    const isSaved = saved.includes(`${post.source}:${post.id}`);
    toggleSaved(post);
    if (!isSaved && settings.autoFavouriteSaved) markSuccessfulMedia(post);
  }, [saved, toggleSaved, settings.autoFavouriteSaved, markSuccessfulMedia]);

  const [showFavourites, setShowFavourites] = useState(false);
  const [showReverseImageSearch, setShowReverseImageSearch] = useState(false);
  const [reversePosts, setReversePosts] = useState<BooruPost[]>([]);

  const restoredTabContext = useRef<string | null>(null);

  // Remote tab-list updates must not restore a session or change the current page.
  // The active tab is device-local, so only a local tab selection triggers this.
  useEffect(() => {
    const context = searchTabs.activeTabId ?? "home";
    const tab = searchTabs.tabs.find(item => item.id === searchTabs.activeTabId);
    restoredTabContext.current = context;
    if (!tab) return;
    restoreSession(tab);
    setSearchTags(tab.searchTags);
    setTagDraft(tab.tagDraft);
    setShowFavourites(false);
    setShowForYou(false);
    setSelected(null);
  }, [searchTabs.activeTabId]);

  useLayoutEffect(() => {
    if (!searchTabs.activeTabId) return;
    const context = searchTabs.activeTabId;
    // Only persist after a local tab/session change. Remote list updates are passive.
    if (restoredTabContext.current !== context) return;
    searchTabs.updateActiveTab({ query, searchTags, tagDraft, source, page });
  }, [query, searchTags, tagDraft, source, page, searchTabs.activeTabId]);


const { wallpaperLayers, activeWallpaperLayer, currentAutomaticWallpaper, rejectAutomaticWallpaper } = useWallpaper(settings, networkInitialised, warpStatus.connected);
  const [automaticWallpaperMenu, setAutomaticWallpaperMenu] = useState<{ x: number; y: number } | null>(null);
  const wallpaperLongPress = useLongPress((x, y) => {
    if (!settings.wallpaperUrl.trim() && currentAutomaticWallpaper) setAutomaticWallpaperMenu({ x, y });
  });
  const isWallpaperTarget = (event: React.PointerEvent<HTMLElement>) => event.target === event.currentTarget || (event.target instanceof Element && event.target.closest(".wallpaper-layer") !== null);

const { galleryPosts: visiblePosts, sortMode, setSortMode } = useGalleryPosts({ posts, favouritePosts, favourites, showFavourites, showForYou, settings });
  const activeGalleryPosts = showReverseImageSearch ? reversePosts : visiblePosts;
  const setActiveGalleryPosts = showReverseImageSearch ? setReversePosts : setPosts;
  const { contextMenu, setContextMenu, openContextMenu, openContextMenuAt, hidePost, closeViewer, moveViewer } = useGalleryController(activeGalleryPosts, setActiveGalleryPosts, selected, setSelected);
  const { addToPhotoPrism, saveImage } = useMediaActions(settings, setDownloads, () => setSelected(null), markSuccessfulMedia);
  const { addBlacklistedTag, removeBlacklistedTag, toggleSource } = useSettingsActions(settings, updateSettings, setSettings, tagInput, setTagInput);


  function changeSource(value: string) {
    selectSource(value);
    setShowFavourites(false);
  }

  function goHome() {
    setShowReverseImageSearch(false);
    searchTabs.selectHome();
    setSelected(null);
    setSettingsOpen(false);
    setShowDownloads(false);
    setShowFavourites(false);
    setMenuOpen(false);
    setSearchTags([]);
    setTagDraft("");
    resetSearch();
  }

  function imageFor(post: BooruPost) {
    return offlineFavourites.includes(postKey(post))
      ? localFavouriteMediaUrl(post)
      : getImageForPost(post, settings.quality);
  }

  function followPostArtist(post: BooruPost) {
    const artist = primaryArtist(post.artist);
    if (artist) following.toggleFollowArtist(artist);
  }

  function openPostActions(post: BooruPost) {
    setContextMenu({ post, x: 8, y: 8, origin: "viewer" });
  }



  useKeyboardShortcuts({ selected, moveViewer, closeViewer, settingsOpen, setSettingsOpen, contextMenu, setContextMenu, menuOpen, setMenuOpen });

  const appClasses = [
    "app",
    `theme-${settings.theme}`,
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
      onContextMenu={event => {
        if (event.target !== event.currentTarget || settings.wallpaperUrl.trim() || !currentAutomaticWallpaper) return;
        event.preventDefault();
        setAutomaticWallpaperMenu({ x: event.clientX, y: event.clientY });
      }}
      onPointerDown={event => { if (isWallpaperTarget(event)) wallpaperLongPress.onPointerDown(event); }}
      onPointerMove={wallpaperLongPress.onPointerMove}
      onPointerUp={wallpaperLongPress.onPointerUp}
      onPointerCancel={wallpaperLongPress.onPointerCancel}
      className={appClasses}
      data-theme={settings.theme}
      
      style={{
        "--night-brightness": 1 - settings.nightDim / 100,
        "--wallpaper-dim": settings.wallpaperDim / 100,
        "--glass-blur": `${settings.glassBlur}px`,
      } as React.CSSProperties}
    >

<div
  className={`wallpaper-layer ${activeWallpaperLayer === "a" ? "active" : ""}`}
>
  {wallpaperLayers.a && <img src={wallpaperLayers.a} referrerPolicy={imageReferrerPolicy(wallpaperLayers.a)} alt="" />}
</div>

<div
  className={`wallpaper-layer ${activeWallpaperLayer === "b" ? "active" : ""}`}
>
  {wallpaperLayers.b && <img src={wallpaperLayers.b} referrerPolicy={imageReferrerPolicy(wallpaperLayers.b)} alt="" />}
</div>


<header className="topbar">
  <button
    className="menu-toggle"
    onClick={() => setMenuOpen(true)}
    aria-label="Open navigation"
    title="Navigation"
  >
    <span className="miru-symbol" aria-hidden="true">menu</span>
  </button>

  <button
    className="logo"
    onClick={goHome}
  >
    miru<span>.</span>
  </button>

{!settingsOpen && !showDownloads && !showReverseImageSearch && (
    <>

<SearchBar source={source} autocompleteSources={availableSources.filter(name => settings.sources[name])} searchTags={searchTags} tagDraft={tagDraft} setTagDraft={setTagDraft} inputRef={searchInputRef} commitSearchTags={commitSearchTags} commitSearchTag={commitSearchTag} removeSearchTag={removeSearchTag} setSearchTags={setSearchTags} setQuery={setQuery} setPage={setPage} historyOpen={searchHistoryOpen} setHistoryOpen={setSearchHistoryOpen} recentSearches={recentSearches} removeRecentSearch={removeRecentSearch} changeQuery={changeQuery} setShowForYou={setShowForYou} setShowFavourites={setShowFavourites} setShowFollowing={setShowFollowing} submitSearch={handleSubmitSearch} />

    </>
  )}
</header>


<NavigationDrawer
  open={menuOpen}
  downloadsCount={downloads.length}
  favouritesCount={favourites.length}
  homeActive={!settingsOpen && !showDownloads && !showFavourites && !showForYou && !showFollowing && !showReverseImageSearch && !searchTabs.activeTabId}
  reverseSearchActive={showReverseImageSearch}
  forYouActive={showForYou}
  followingActive={showFollowing}
  followingCount={following.followedArtists.length}
  favouritesActive={showFavourites}
  downloadsActive={showDownloads}
  settingsActive={settingsOpen}
  onClose={() => setMenuOpen(false)}
  onHome={goHome}
  onReverseSearch={() => { searchTabs.updateActiveTab({ query, searchTags, tagDraft, source, page }); searchTabs.selectHome(); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); setShowForYou(false); setShowFollowing(false); setShowReverseImageSearch(true); setSelected(null); setMenuOpen(false); }}
  onForYou={() => { setShowReverseImageSearch(false); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); setShowFollowing(false); openForYou(); setMenuOpen(false); }}
  onFollowing={() => { setShowReverseImageSearch(false); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); openFollowing(); setMenuOpen(false); }}
  onFavourites={() => { setShowReverseImageSearch(false); setShowDownloads(false); setSettingsOpen(false); setShowForYou(false); setShowFollowing(false); setShowFavourites(true); setMenuOpen(false); }}
  onDownloads={() => { setShowReverseImageSearch(false); setShowDownloads(true); setSettingsOpen(false); setShowFollowing(false); setShowFavourites(false); setShowForYou(false); setMenuOpen(false); }}
  onSettings={() => { setShowReverseImageSearch(false); setShowDownloads(false); setShowFavourites(false); setShowFollowing(false); setSettingsOpen(true); setMenuOpen(false); }}
  tabs={searchTabs.tabs}
  activeTabId={searchTabs.activeTabId}
  onSelectTab={id => { setShowReverseImageSearch(false); searchTabs.updateActiveTab({ query, searchTags, tagDraft, source, page }); searchTabs.selectTab(id); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); setShowForYou(false); setShowFollowing(false); setMenuOpen(false); }}
  onCreateTab={() => { setShowReverseImageSearch(false); searchTabs.createTab(); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); setShowForYou(false); setShowFollowing(false); setMenuOpen(false); }}
  onCloseTab={searchTabs.closeTab}
/>

{showDownloads ? (
  <DownloadsPage downloads={downloads} setDownloads={setDownloads} />
) : settingsOpen ? (
  <SettingsLayout section={settingsSection} onSectionChange={setSettingsSection}>
            {settingsSection === "miru-server" && <MiruServerSettings server={miruServer} />}{settingsSection === "security" && <SecuritySettings />}{settingsSection === "about" && <section className="settings-card about-panel"><img src={logoUrl} alt="MIRU logo" /><p>Made with &lt;3 by Zel</p><a href="https://github.com/z3lc/MIRU" target="_blank" rel="noreferrer">GitHub repository ↗</a></section>}{settingsSection === "updates" && <UpdateSettings />}{settingsSection === "developer" && <DeveloperSettings />}{settingsSection === "appearance" && <AppearanceSettings settings={settings} updateSettings={updateSettings} wallpaperLayers={wallpaperLayers} activeWallpaperLayer={activeWallpaperLayer} />}{settingsSection === "sources" && <SourcesSettings availableSources={availableSources} booruConfigs={booruConfigs} settings={settings} updateSettings={updateSettings} toggleSource={toggleSource} />}{settingsSection === "content" && <ContentSettings settings={settings} updateSettings={updateSettings} tagInput={tagInput} setTagInput={setTagInput} addBlacklistedTag={addBlacklistedTag} removeBlacklistedTag={removeBlacklistedTag} setNsfwPrompt={setNsfwPrompt} />}{settingsSection === "integrations" && (
  <>
    <div className="settings-page-heading">
      <span className="settings-eyebrow">CONNECT YOUR SERVICES</span>
      <h1>Integrations</h1>
      <p>Connect MIRU to the services you already use.</p>
    </div>
    <PhotoPrismSettings settings={settings} status={photoPrismStatus} password={photoPrismPassword} passwordSaved={photoPrismPasswordSaved} message={photoPrismMessage} updateSettings={updateSettings} setPassword={setPhotoPrismPassword} setStatus={setPhotoPrismStatus} setPasswordSaved={setPhotoPrismPasswordSaved} setMessage={setPhotoPrismMessage} testConnection={testPhotoPrismConnection} saveConnection={savePhotoPrismConnection} />
    <WarpSettings settings={settings} status={warpStatus} uiStatus={warpUiStatus} uiLabel={warpUiLabel} uiMessage={warpUiMessage} initialised={warpInitialised} busy={warpBusy} testing={warpTesting} lastTest={warpLastTest} changeEnabled={changeWarpEnabled} testConnection={testWarpConnection} />
    <WireGuardSettings settings={settings} status={wireguard.status} busy={wireguard.busy} importConfig={wireguard.importConfig} connect={wireguard.connect} disconnect={wireguard.disconnect} testConnection={wireguard.testConnection} forgetConfig={wireguard.forgetConfig} />
  </>
)}
  </SettingsLayout>
      ) : showReverseImageSearch ? (
        <ReverseImageSearchPage settings={settings} posts={reversePosts} setPosts={setReversePosts} favourites={favourites} saved={saved} imageFor={imageFor} openContextMenu={openContextMenu} openContextMenuAt={openContextMenuAt} setSelected={setSelected} toggleFavourite={toggleFavourite} />
      ) : (
        <>
          <GalleryPage availableSources={availableSources} validationMessage={validationMessage} source={source} settings={settings} errors={errors} loading={loading} posts={posts} visiblePosts={visiblePosts} showFavourites={showFavourites} showForYou={showForYou} showFollowing={showFollowing} recommendationQueries={recommendationQueries} query={query} page={page} changeSource={changeSource} imageFor={imageFor} openContextMenu={openContextMenu} openContextMenuAt={openContextMenuAt} setSelected={setSelected} toggleFavourite={toggleFavourite} favourites={favourites} saved={saved} sortMode={sortMode} setSortMode={setSortMode} pagination={search.pagination} knownPages={search.knownPages} navigateToPage={search.navigateToPage} />
        </>
      )}

      <ImageViewer
        selected={selected}
        setShowReverseImageSearch={setShowReverseImageSearch}
        imageFor={imageFor}
        closeViewer={closeViewer}
        moveViewer={moveViewer}
        changeQuery={changeQuery}
        submitSearch={handleSubmitSearch}
        setShowForYou={setShowForYou}
        setShowFavourites={setShowFavourites}
        setShowFollowing={setShowFollowing}
        toggleFavourite={toggleFavourite}
        favourites={favourites}
        saveImage={saveImage}
        addToPhotoPrism={addToPhotoPrism}
        openPostActions={openPostActions}
        isFollowingArtist={following.isFollowingArtist}
        toggleFollowArtist={followPostArtist}
      />

      <ContextMenu contextMenu={contextMenu} setContextMenu={setContextMenu} saveImage={saveImage} addToPhotoPrism={addToPhotoPrism} toggleFavourite={toggleFavourite} favourites={favourites} saved={saved} toggleSaved={toggleSavedWithAutomation} hidePost={hidePost} isFollowingArtist={following.isFollowingArtist} toggleFollowArtist={followPostArtist} />
      <AutomaticWallpaperMenu position={automaticWallpaperMenu} onClose={() => setAutomaticWallpaperMenu(null)} onReject={() => { void rejectAutomaticWallpaper(); }} onKeep={() => { if (currentAutomaticWallpaper?.imageUrl) updateSettings({ wallpaperUrl: currentAutomaticWallpaper.imageUrl }); }} />

      {nsfwPrompt && (
        <div className="settings-backdrop warning-backdrop">
          <section
            className="warning-panel"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="nsfw-dialog-title"
            aria-describedby="nsfw-dialog-description"
          >
            <div className="warning-heading">
              <span className="warning-icon miru-symbol" aria-hidden="true">warning</span>
              <div>
                <span className="warning-eyebrow">CONTENT RATING</span>
                <h2 id="nsfw-dialog-title">Adults only</h2>
              </div>
            </div>

            <p id="nsfw-dialog-description">
              This may show sexually explicit or adult content. Continue only if
              you are at least 18 and legally permitted to view it where you live.
            </p>

            <div className="warning-actions">
              <button className="secondary-button" onClick={() => setNsfwPrompt(false)}>
                Cancel
              </button>

              <button
                className="primary-button"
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

      <div className="toast-stack">
        <SystemToast />
        <DownloadToast
          downloads={toastDownloads}
          onOpen={() => {
            setShowDownloads(true);
            setSettingsOpen(false);
            setShowFavourites(false);
            setShowForYou(false);
          }}
          onDismiss={dismissToast}
        />
      </div>
    </main>
  );
}





function PinGateScreen({ gateState, gateError, checkPin, onUnlock }: { gateState: "checking" | "locked" | "error"; gateError: string; checkPin: () => void; onUnlock: () => void }) {
  const { settings, updateSettings } = useSettings();
  const { warpStatus, warpInitialised } = useWarp(settings, updateSettings);
  const wireguard = useWireGuard(settings, updateSettings);
  const networkInitialised = warpInitialised && wireguard.initialised;
  const { wallpaperLayers, activeWallpaperLayer } = useWallpaper(settings, networkInitialised, warpStatus.connected);
  const gateClasses = ["app", `theme-${settings.theme}`, "pin-gate-app"].join(" ");
  const gateStyle = { "--wallpaper-dim": settings.wallpaperDim / 100, "--glass-blur": `${settings.glassBlur}px` } as React.CSSProperties;
  const gateBackground = (
    <>
      <div className={`wallpaper-layer ${activeWallpaperLayer === "a" ? "active" : ""}`}>
        {wallpaperLayers.a && <img src={wallpaperLayers.a} alt="" />}
      </div>
      <div className={`wallpaper-layer ${activeWallpaperLayer === "b" ? "active" : ""}`}>
        {wallpaperLayers.b && <img src={wallpaperLayers.b} alt="" />}
      </div>
    </>
  );
  if (gateState === "checking") {
    return <main className={gateClasses} data-theme={settings.theme} style={gateStyle}>{gateBackground}<div className="pin-gate"><p>Checking MIRU security…</p></div></main>;
  }
  if (gateState === "error") {
    return (
      <main className={gateClasses} data-theme={settings.theme} style={gateStyle}>{gateBackground}<div className="pin-gate">
        <section className="pin-gate-card">
          <div className="pin-gate-brand">miru<span>.</span></div>
          <h1>Secure storage unavailable</h1>
          <p>MIRU couldn't check its saved PIN, so the app has stayed locked.</p>
          <p className="security-error" role="alert">{gateError}</p>
          <button className="primary-button pin-gate-submit" onClick={() => void checkPin()}>Try again</button>
        </section>
      </div></main>
    );
  }
  if (gateState === "locked") {
    return <main className={gateClasses} data-theme={settings.theme} style={gateStyle}>{gateBackground}<PinGate onUnlock={onUnlock} /></main>;
  }

  return null;
}

export default function App() {
  const [gateState, setGateState] = useState<"checking" | "locked" | "unlocked" | "error">("checking");
  const [gateError, setGateError] = useState("");

  const checkPin = useCallback(async () => {
    setGateState("checking");
    setGateError("");
    try {
      const enabled = await invoke<boolean>("app_pin_status");
      setGateState(enabled ? "locked" : "unlocked");
    } catch (error) {
      setGateError(String(error));
      setGateState("error");
    }
  }, []);

  useEffect(() => { void checkPin(); }, [checkPin]);

  if (gateState !== "unlocked") {
    return <PinGateScreen gateState={gateState} gateError={gateError} checkPin={() => void checkPin()} onUnlock={() => setGateState("unlocked")} />;
  }
  return <AppContent />;
}
