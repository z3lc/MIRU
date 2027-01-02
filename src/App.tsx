
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import logoUrl from "../assets/miru_logo.png";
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
import "./styles/index.css";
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
import { TagsSettings } from "./settings/TagsSettings";
import { PhotoPrismSettings } from "./settings/PhotoPrismSettings";
import { WarpSettings } from "./settings/WarpSettings";
import { WireGuardSettings } from "./settings/WireGuardSettings";
import { DnsSettings } from "./settings/DnsSettings";
import { SettingsLayout } from "./settings/SettingsLayout";
import { AutomaticWallpaperMenu } from "./components/AutomaticWallpaperMenu";
import { DeveloperSettings } from "./settings/DeveloperSettings";
import { UpdateSettings } from "./settings/UpdateSettings";
import { useLongPress } from "./hooks/useLongPress";
import { useSearchTabs } from "./hooks/useSearchTabs";
import { useFollowing, primaryArtist } from "./hooks/useFollowing";
import { ReverseImageSearchPage } from "./features/reverseSearch/ReverseImageSearchPage";
import { SecuritySettings } from "./settings/SecuritySettings";
import { AboutSettings } from "./settings/AboutSettings";
import { LibrarySettings } from "./settings/LibrarySettings";
import { PinGate } from "./components/PinGate";
import { useLibraryTools } from "./hooks/useLibraryTools";
import { CollectionsPage } from "./components/CollectionsPage";
import { SelectionStack } from "./components/SelectionStack";

function AppContent() {
  const { downloads, setDownloads, toastDownloads, dismissToast } = useDownloads();
  const [showDownloads, setShowDownloads] = useState(false);
  const [tagInput, setTagInput] = useState("");

  const { settings, setSettings, updateSettings, dnsInitialised } = useSettings();
  const [selected, setSelected] = useState<BooruPost | null>(null);
  const [bulkSelectedPosts, setBulkSelectedPosts] = useState<BooruPost[]>([]);
  const [selectionStackPosts, setSelectionStackPosts] = useState<BooruPost[]>([]);
  const [collectionViewerPosts, setCollectionViewerPosts] = useState<BooruPost[] | null>(null);
  const addToSelectionStack = useCallback((post: BooruPost) => setSelectionStackPosts(current => current.some(item => postKey(item) === postKey(post)) ? current : [...current, post]), []);
  const bulkSelectedKeys = bulkSelectedPosts.map(postKey);
  const toggleBulkSelect = useCallback((post: BooruPost) => setBulkSelectedPosts(current => current.some(item => postKey(item) === postKey(post)) ? current.filter(item => postKey(item) !== postKey(post)) : [...current, post]), []);
  const clearBulkSelection = useCallback(() => setBulkSelectedPosts([]), []);
  const library = useLibraryTools();
  const clearSelectionForSearch = useCallback(() => { setSelected(null); clearBulkSelection(); }, [clearBulkSelection]);
  const { warpStatus, warpInitialised, warpBusy, warpTesting, warpLastTest, changeWarpEnabled, testWarpConnection } = useWarp(settings, updateSettings);
  const wireguard = useWireGuard(settings, updateSettings);
  const networkInitialised = warpInitialised && wireguard.initialised && dnsInitialised;
  const following = useFollowing();
  const search = useBooruSearch(settings, networkInitialised, warpStatus.connected, following.followedArtists, clearSelectionForSearch);
  const { query, setQuery, source, selectSource, availableSources, booruConfigs, posts, setPosts, errors, loading, page, setPage,
    showForYou, setShowForYou, showFollowing, setShowFollowing, openForYou, openFollowing, resetSearch, recentSearches, removeRecentSearch, recommendationQueries, submitSearch, validationMessage, restoreSession } = search;
  const { searchTags, setSearchTags, tagDraft, setTagDraft, searchInputRef, commitSearchTags, commitSearchTag, removeSearchTag, changeQuery } = useSearchTags(setQuery, setPage);
  const searchTabs = useSearchTabs();
  function handleSubmitSearch(value?: string) {
    setShowCollections(false);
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

  const { favouritePosts, favourites, offlineFavourites, storageReady, toggleFavourite, ensureOffline } = useFavourites();
  const { saved, savedPosts, toggleSaved, markSaved } = useSaved();
  useEffect(() => { library.ensureSystemCollections(favouritePosts, savedPosts); }, [favouritePosts, savedPosts]);
  useEffect(() => {
    if (!storageReady) return;
    const posts = library.collections.flatMap(collection => collection.posts);
    let cancelled = false;
    let timer = 0;
    let index = 0;
    const processNext = () => {
      if (cancelled || index >= posts.length) return;
      void ensureOffline(posts[index++]);
      if (index < posts.length) timer = window.setTimeout(processNext, 40);
    };
    timer = window.setTimeout(processNext, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [library.collections, storageReady]);
  const markSuccessfulMedia = useCallback((post: BooruPost) => {
    markSaved(post);
    if (settings.autoFavouriteDownloaded && !favourites.includes(`${post.source}:${post.id}`)) toggleFavourite(post);
  }, [markSaved, settings.autoFavouriteDownloaded, favourites, toggleFavourite]);
  const addPostsToCollection = useCallback((posts: BooruPost[], collectionId: string) => { library.addPostsToCollection(posts, collectionId); if (settings.autoFavouriteCollections) { const alreadyFavourite = new Set(favourites); for (const post of posts) if (!alreadyFavourite.has(postKey(post))) toggleFavourite(post); } }, [library.addPostsToCollection, settings.autoFavouriteCollections, favourites, toggleFavourite]);
  const addPostToCollection = useCallback((post: BooruPost, collectionId: string) => addPostsToCollection([post], collectionId), [addPostsToCollection]);
  const createPostsCollection = useCallback((posts: BooruPost[], name: string) => { library.createCollectionWithPosts(posts, name); if (settings.autoFavouriteCollections) { const alreadyFavourite = new Set(favourites); for (const post of posts) if (!alreadyFavourite.has(postKey(post))) toggleFavourite(post); } }, [library.createCollectionWithPosts, settings.autoFavouriteCollections, favourites, toggleFavourite]);
  const createPostCollection = useCallback((post: BooruPost, name: string) => createPostsCollection([post], name), [createPostsCollection]);
  const toggleSavedWithAutomation = useCallback((post: BooruPost) => {
    const isSaved = saved.includes(`${post.source}:${post.id}`);
    toggleSaved(post);
    if (!isSaved && settings.autoFavouriteSaved) markSuccessfulMedia(post);
  }, [saved, toggleSaved, settings.autoFavouriteSaved, markSuccessfulMedia]);

  const [showFavourites, setShowFavourites] = useState(false);
  const [showCollections, setShowCollections] = useState(false);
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
  const { contextMenu, setContextMenu, openContextMenu, openContextMenuAt, hidePost, closeViewer: closeGalleryViewer, moveViewer } = useGalleryController(showCollections && collectionViewerPosts ? collectionViewerPosts : activeGalleryPosts, setActiveGalleryPosts, selected, setSelected);
  const closeViewer = useCallback(() => { setCollectionViewerPosts(null); closeGalleryViewer(); }, [closeGalleryViewer]);
  const openCollectionPost = useCallback((post: BooruPost, collectionPosts: BooruPost[]) => { setCollectionViewerPosts(collectionPosts); setSelected(post); }, []);
  const { addToPhotoPrism, saveImage, saveSelectedToFile, addSelectedToPhotoPrism, scrapePageToZip } = useMediaActions(settings, setDownloads, () => { setSelected(null); clearBulkSelection(); }, markSuccessfulMedia);
  const { addBlacklistedTag, removeBlacklistedTag, toggleSource } = useSettingsActions(settings, updateSettings, setSettings, tagInput, setTagInput);


  function changeSource(value: string) {
    setShowCollections(false);
    selectSource(value);
    setShowFavourites(false);
  }

  function goHome() {
    setShowCollections(false);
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
    <img src={logoUrl} alt="MIRU" />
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
  homeActive={!settingsOpen && !showDownloads && !showFavourites && !showCollections && !showForYou && !showFollowing && !showReverseImageSearch && !searchTabs.activeTabId}
  reverseSearchActive={showReverseImageSearch}
  forYouActive={showForYou}
  followingActive={showFollowing}
  followingCount={following.followedArtists.length}
  collectionsActive={showCollections}
  onCollections={() => { setShowReverseImageSearch(false); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); setShowForYou(false); setShowFollowing(false); setShowCollections(true); setMenuOpen(false); }}
  downloadsActive={showDownloads}
  settingsActive={settingsOpen}
  onClose={() => setMenuOpen(false)}
  onHome={goHome}
  onReverseSearch={() => { searchTabs.updateActiveTab({ query, searchTags, tagDraft, source, page }); searchTabs.selectHome(); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); setShowForYou(false); setShowFollowing(false); setShowReverseImageSearch(true); setSelected(null); setMenuOpen(false); }}
  onForYou={() => { setShowCollections(false); setShowReverseImageSearch(false); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); setShowFollowing(false); openForYou(); setMenuOpen(false); }}
  onFollowing={() => { setShowCollections(false); setShowReverseImageSearch(false); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); openFollowing(); setMenuOpen(false); }}
  onDownloads={() => { setShowCollections(false); setShowReverseImageSearch(false); setShowDownloads(true); setSettingsOpen(false); setShowFollowing(false); setShowFavourites(false); setShowForYou(false); setMenuOpen(false); }}
  onSettings={() => { setShowCollections(false); setShowReverseImageSearch(false); setShowDownloads(false); setShowFavourites(false); setShowFollowing(false); setSettingsOpen(true); setMenuOpen(false); }}
  tabs={searchTabs.tabs}
  activeTabId={searchTabs.activeTabId}
  onSelectTab={id => { setShowCollections(false); setShowReverseImageSearch(false); searchTabs.updateActiveTab({ query, searchTags, tagDraft, source, page }); searchTabs.selectTab(id); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); setShowForYou(false); setShowFollowing(false); setMenuOpen(false); }}
  onCreateTab={() => { setShowCollections(false); setShowReverseImageSearch(false); searchTabs.createTab(); setShowDownloads(false); setSettingsOpen(false); setShowFavourites(false); setShowForYou(false); setShowFollowing(false); setMenuOpen(false); }}
  onCloseTab={searchTabs.closeTab}
/>

{showDownloads ? (
  <DownloadsPage downloads={downloads} setDownloads={setDownloads} settings={settings} />
) : settingsOpen ? (
  <SettingsLayout section={settingsSection} onSectionChange={setSettingsSection}>
            {settingsSection === "miru-server" && <MiruServerSettings server={miruServer} />}{settingsSection === "security" && <SecuritySettings />}{settingsSection === "about" && <AboutSettings logoUrl={logoUrl} />}{settingsSection === "updates" && <UpdateSettings networkInitialised={networkInitialised} />}{settingsSection === "developer" && <DeveloperSettings />}{settingsSection === "appearance" && <AppearanceSettings settings={settings} updateSettings={updateSettings} />}{settingsSection === "sources" && <SourcesSettings availableSources={availableSources} booruConfigs={booruConfigs} settings={settings} updateSettings={updateSettings} toggleSource={toggleSource} />}{settingsSection === "content" && <ContentSettings settings={settings} updateSettings={updateSettings} setNsfwPrompt={setNsfwPrompt} />}{settingsSection === "tags" && <TagsSettings settings={settings} updateSettings={updateSettings} tagInput={tagInput} setTagInput={setTagInput} addBlacklistedTag={addBlacklistedTag} removeBlacklistedTag={removeBlacklistedTag} />}{settingsSection === "library" && <LibrarySettings exportLibrary={library.exportLibrary} importLibrary={library.importLibrary} />}{settingsSection === "networking" && (
  <>
    <div className="settings-page-heading">
      <span className="settings-eyebrow">CONNECTIONS & ROUTING</span>
      <h1>Networking</h1>
      <p>Manage how MIRU connects to image boards and the internet.</p>
    </div>
    <DnsSettings settings={settings} updateSettings={updateSettings} tunnelActive={warpStatus.connected || wireguard.status.connected} />
    <WarpSettings settings={settings} status={warpStatus} uiStatus={warpUiStatus} uiLabel={warpUiLabel} uiMessage={warpUiMessage} initialised={warpInitialised} busy={warpBusy} testing={warpTesting} lastTest={warpLastTest} changeEnabled={changeWarpEnabled} testConnection={testWarpConnection} />
    <WireGuardSettings settings={settings} status={wireguard.status} busy={wireguard.busy} importConfig={wireguard.importConfig} connect={wireguard.connect} disconnect={wireguard.disconnect} testConnection={wireguard.testConnection} forgetConfig={wireguard.forgetConfig} />
  </>
)}
{settingsSection === "integrations" && (
  <>
    <div className="settings-page-heading">
      <span className="settings-eyebrow">CONNECT YOUR SERVICES</span>
      <h1>Integrations</h1>
      <p>Connect MIRU to the services you already use.</p>
    </div>
    <PhotoPrismSettings settings={settings} status={photoPrismStatus} password={photoPrismPassword} passwordSaved={photoPrismPasswordSaved} message={photoPrismMessage} updateSettings={updateSettings} setPassword={setPhotoPrismPassword} setStatus={setPhotoPrismStatus} setPasswordSaved={setPhotoPrismPasswordSaved} setMessage={setPhotoPrismMessage} testConnection={testPhotoPrismConnection} saveConnection={savePhotoPrismConnection} />
  </>
)}
  </SettingsLayout>
      ) : showReverseImageSearch ? (
        <ReverseImageSearchPage settings={settings} posts={reversePosts} setPosts={setReversePosts} favourites={favourites} saved={saved} imageFor={imageFor} openContextMenu={openContextMenu} openContextMenuAt={openContextMenuAt} setSelected={setSelected} toggleFavourite={toggleFavourite} onStackPost={addToSelectionStack} stackKeys={selectionStackPosts.map(postKey)} />
      ) : (
        <>
          {showCollections ? <CollectionsPage collections={library.collections} imageFor={imageFor} onOpenPost={openCollectionPost} onRemoveCollection={library.removeCollection} onRemovePost={library.removeFromCollection} settings={settings} favourites={favourites} saved={saved} toggleFavourite={toggleFavourite} openContextMenu={openContextMenu} openContextMenuAt={openContextMenuAt} selectedKeys={bulkSelectedKeys} toggleSelect={toggleBulkSelect} onStackPost={addToSelectionStack} stackKeys={selectionStackPosts.map(postKey)} /> : <GalleryPage libraryTools={null} selectedKeys={bulkSelectedKeys} toggleSelect={toggleBulkSelect} onStackPost={addToSelectionStack} stackKeys={selectionStackPosts.map(postKey)} availableSources={availableSources} validationMessage={validationMessage} source={source} settings={settings} errors={errors} loading={loading} posts={posts} visiblePosts={visiblePosts} showFavourites={showFavourites} showForYou={showForYou} showFollowing={showFollowing} recommendationQueries={recommendationQueries} query={query} page={page} changeSource={changeSource} imageFor={imageFor} openContextMenu={openContextMenu} openContextMenuAt={openContextMenuAt} setSelected={setSelected} toggleFavourite={toggleFavourite} favourites={favourites} saved={saved} sortMode={sortMode} setSortMode={setSortMode} pagination={search.pagination} knownPages={search.knownPages} navigateToPage={search.navigateToPage} /> }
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

      <ContextMenu contextMenu={contextMenu} setContextMenu={setContextMenu} saveImage={saveImage} addToPhotoPrism={addToPhotoPrism} saveSelectedToFile={saveSelectedToFile} addSelectedToPhotoPrism={addSelectedToPhotoPrism} scrapePageToZip={scrapePageToZip} selectedPosts={bulkSelectedPosts} pagePosts={activeGalleryPosts} collections={library.collections} addToCollection={addPostToCollection} addPostsToCollection={addPostsToCollection} createCollection={createPostCollection} createPostsCollection={createPostsCollection} toggleFavourite={toggleFavourite} favourites={favourites} saved={saved} toggleSaved={toggleSavedWithAutomation} hidePost={hidePost} isFollowingArtist={following.isFollowingArtist} toggleFollowArtist={followPostArtist} removeFromCollection={library.removeFromCollection} />
      <SelectionStack
        posts={selectionStackPosts}
        imageFor={imageFor}
        collections={library.collections}
        onClear={() => setSelectionStackPosts([])}
        onOpenPost={setSelected}
        onSaveToFile={async items => { await saveSelectedToFile(items); setSelectionStackPosts([]); }}
        onSaveToPhotoPrism={async items => { await addSelectedToPhotoPrism(items); setSelectionStackPosts([]); }}
        onAddToCollection={(items, collectionId) => { addPostsToCollection(items, collectionId); setSelectionStackPosts([]); }}
        onCreateCollection={(items, name) => { createPostsCollection(items, name); setSelectionStackPosts([]); }}
      />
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
                  updateSettings({ nsfw: true, ratingPreference: "explicit" });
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
  const { settings, updateSettings, dnsInitialised } = useSettings();
  const { warpStatus, warpInitialised } = useWarp(settings, updateSettings);
  const wireguard = useWireGuard(settings, updateSettings);
  const networkInitialised = warpInitialised && wireguard.initialised && dnsInitialised;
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
          <img className="pin-gate-brand-image" src={logoUrl} alt="MIRU" />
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
