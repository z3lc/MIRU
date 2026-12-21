import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { BooruPost } from "../booru";
import { displayMediaUrl, imageReferrerPolicy } from "../lib/media";
import { logGalleryImageDiagnostic } from "../lib/galleryImageDiagnostics";

type ActiveVideoPreview = {
  owner: symbol;
  release: () => void;
};

let activeMediaOwner: symbol | null = null;
let activeVideoPreview: ActiveVideoPreview | null = null;
let mediaViewportObserver: IntersectionObserver | null = null;
const mediaViewportSubscribers = new Map<Element, (visible: boolean) => void>();
const mediaDeactivationSubscribers = new Set<() => void>();
const mediaOwnerDeactivation = new Map<symbol, () => void>();

export function deactivateGalleryMediaPreviews() {
  for (const deactivate of mediaDeactivationSubscribers) deactivate();
}

function observeMediaViewport(element: Element, onVisibilityChange: (visible: boolean) => void) {
  if (typeof IntersectionObserver === "undefined") {
    onVisibilityChange(true);
    return () => {};
  }

  if (!mediaViewportObserver) {
    mediaViewportObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        mediaViewportSubscribers.get(entry.target)?.(entry.isIntersecting);
      }
    }, { rootMargin: "0px" });
  }

  mediaViewportSubscribers.set(element, onVisibilityChange);
  mediaViewportObserver.observe(element);
  return () => {
    mediaViewportSubscribers.delete(element);
    mediaViewportObserver?.unobserve(element);
    if (mediaViewportSubscribers.size === 0) {
      mediaViewportObserver?.disconnect();
      mediaViewportObserver = null;
    }
  };
}

function claimMediaOwner(owner: symbol) {
  if (activeMediaOwner === owner) return;
  const previousOwner = activeMediaOwner;
  activeMediaOwner = owner;
  activeVideoPreview?.release();
  if (previousOwner) mediaOwnerDeactivation.get(previousOwner)?.();
}

function releaseMediaOwner(owner: symbol) {
  if (activeMediaOwner === owner) activeMediaOwner = null;
  if (activeVideoPreview?.owner === owner) activeVideoPreview.release();
}

function startVideoPreview(owner: symbol, video: HTMLVideoElement, onFailure: () => void) {
  if (activeMediaOwner !== owner) return () => {};

  activeVideoPreview?.release();
  let released = false;
  const active: ActiveVideoPreview = {
    owner,
    release: () => {
      if (released) return;
      released = true;
      video.pause();
      video.removeAttribute("src");
      video.load();
      if (activeVideoPreview === active) activeVideoPreview = null;
    },
  };
  activeVideoPreview = active;

  video.muted = true;
  const playRequest = video.play();
  playRequest.catch(error => {
    if (released || activeMediaOwner !== owner || activeVideoPreview !== active || !video.isConnected) return;
    if (error instanceof DOMException && error.name === "AbortError") return;
    onFailure();
  });

  return active.release;
}

function logDirectImageEvent(eventName: "onLoad" | "onError", postId: number, imageUrl: string, event: React.SyntheticEvent<HTMLImageElement>) {
  logGalleryImageDiagnostic(eventName, {
    postId,
    imageUrl,
    currentSrc: event.currentTarget.currentSrc,
    naturalWidth: event.currentTarget.naturalWidth,
    naturalHeight: event.currentTarget.naturalHeight,
    path: "animated-media image",
  });
}

export function GalleryMedia({ post, src }: { post: BooruPost; src: string; alt?: string }) {
  const [hovered, setHovered] = useState(false);
  const [inViewport, setInViewport] = useState(false);
  const [failedVideoUrl, setFailedVideoUrl] = useState<string | null>(null);
  const mediaRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressFillRef = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef(false);
  const ownerRef = useRef<symbol | null>(null);
  if (ownerRef.current === null) ownerRef.current = Symbol("gallery-media");
  const owner = ownerRef.current;

  const isVideo = post.mediaKind === "video";
  const isGif = post.mediaKind === "gif";
  const isAnimated = isVideo || isGif;
  const isLocalFavourite = src.startsWith("miru-favourite://");
  const videoFailed = failedVideoUrl === post.imageUrl;
  const preview = isLocalFavourite && isGif ? src : displayMediaUrl(post.previewUrl || post.sampleUrl || src, post.source);
  const fullImage = isLocalFavourite ? src : displayMediaUrl(post.imageUrl, post.source);
  const effectiveSource = isVideo
    ? (hovered ? `${preview} (poster) + ${post.imageUrl} (video)` : `${preview} (poster)`)
    : isGif
      ? (hovered ? fullImage : preview)
      : src;
  const previousSource = useRef(effectiveSource);

  useEffect(() => {
    if (previousSource.current !== effectiveSource) {
      logGalleryImageDiagnostic("effective-source-changed", {
        postId: post.id,
        previousUrl: previousSource.current,
        imageUrl: effectiveSource,
      });
      previousSource.current = effectiveSource;
    }
  }, [effectiveSource, post.id]);

  useEffect(() => {
    if (!isAnimated || !mediaRef.current) return;
    return observeMediaViewport(mediaRef.current, visible => {
      setInViewport(previous => previous === visible ? previous : visible);
      if (!visible && hoveredRef.current) {
        hoveredRef.current = false;
        setHovered(false);
        releaseMediaOwner(owner);
      }
    });
  }, [isAnimated, owner]);

  useEffect(() => {
    if (!isAnimated) return;
    const deactivate = () => {
      hoveredRef.current = false;
      releaseMediaOwner(owner);
      setHovered(false);
    };
    mediaDeactivationSubscribers.add(deactivate);
    mediaOwnerDeactivation.set(owner, deactivate);
    return () => {
      mediaDeactivationSubscribers.delete(deactivate);
      mediaOwnerDeactivation.delete(owner);
      releaseMediaOwner(owner);
    };
  }, [isAnimated, owner]);

  useEffect(() => {
    if (!isVideo || !hovered || !inViewport || videoFailed) return;
    const video = videoRef.current;
    if (!video) return;
    return startVideoPreview(owner, video, () => {
      releaseMediaOwner(owner);
      setFailedVideoUrl(post.imageUrl);
    });
  }, [hovered, inViewport, isVideo, owner, post.imageUrl, videoFailed]);

  function handleMediaEnter() {
    if (!isAnimated) return;
    claimMediaOwner(owner);
    hoveredRef.current = true;
    setFailedVideoUrl(null);
    setHovered(true);
  }

  function handleMediaLeave() {
    hoveredRef.current = false;
    releaseMediaOwner(owner);
    setHovered(false);
  }

  function handleVideoTimeUpdate(event: React.SyntheticEvent<HTMLVideoElement>) {
    const video = event.currentTarget;
    if (video.duration && Number.isFinite(video.duration) && progressFillRef.current) {
      const percentage = Math.max(0, Math.min(100, (video.currentTime / video.duration) * 100));
      progressFillRef.current.style.transform = `scaleX(${percentage / 100})`;
    }
  }

  function handleVideoError(event: React.SyntheticEvent<HTMLVideoElement>) {
    if (activeMediaOwner !== owner || event.currentTarget !== videoRef.current) return;
    releaseMediaOwner(owner);
    setFailedVideoUrl(post.imageUrl);
  }

  return (
    <div
      ref={mediaRef}
      className={`gallery-media ${isAnimated ? "gallery-media-animated" : ""}`}
      onPointerEnter={handleMediaEnter}
      onPointerLeave={handleMediaLeave}
    >
      {isVideo ? (
        isLocalFavourite ? (
          <video
            className="gallery-image"
            src={src}
            muted loop playsInline
            preload={hovered && inViewport ? "auto" : "metadata"}
            autoPlay={hovered && inViewport}
            onTimeUpdate={handleVideoTimeUpdate}
          />
        ) : (
          <>
            <img className="gallery-image" src={preview} referrerPolicy={imageReferrerPolicy(preview)} loading="lazy" decoding="async" alt="" onLoad={event => logDirectImageEvent("onLoad", post.id, preview, event)} onError={event => logDirectImageEvent("onError", post.id, preview, event)} />
            {hovered && inViewport && !videoFailed && (
              <video
                key={post.imageUrl}
                ref={videoRef}
                className="gallery-image gallery-video-overlay"
                src={post.imageUrl}
                muted loop playsInline preload="none"
                onTimeUpdate={handleVideoTimeUpdate}
                onError={handleVideoError}
              />
            )}
          </>
        )
      ) : isGif ? (
        <img className="gallery-image" src={hovered && inViewport ? fullImage : preview} referrerPolicy={imageReferrerPolicy(hovered && inViewport ? fullImage : preview)} loading="lazy" decoding="async" alt="" onLoad={event => logDirectImageEvent("onLoad", post.id, hovered && inViewport ? fullImage : preview, event)} onError={event => logDirectImageEvent("onError", post.id, hovered && inViewport ? fullImage : preview, event)} />
      ) : (
        <GalleryImage key={src} src={src} alt="" width={post.width} height={post.height} postId={post.id} />
      )}
      {isVideo && hovered && inViewport && videoFailed && <span className="video-error">Video unavailable</span>}
      {isVideo && hovered && inViewport && !videoFailed && (
        <div className="media-progress"><div className="media-progress-fill video-progress-fill" ref={progressFillRef} /></div>
      )}
      {isGif && hovered && inViewport && <div className="media-progress gif-progress"><div className="media-progress-fill" /></div>}
    </div>
  );
}

function GalleryImage({ src, alt, width, height, postId }: { src: string; alt: string; width: number; height: number; postId: number }) {
  const instanceId = useId();
  const [imageState, setImageState] = useState<{ src: string; status: "loaded" | "failed" } | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const latestCurrentSrc = useRef("");
  const loaded = imageState?.src === src && imageState.status === "loaded";
  const failed = imageState?.src === src && imageState.status === "failed";
  const status = failed ? "failed" : loaded ? "loaded" : "loading";

  useEffect(() => {
    const mountedNode = imageRef.current;
    logGalleryImageDiagnostic("image-mounted", {
      postId,
      instanceId,
      imageUrl: src,
      currentSrc: mountedNode?.currentSrc ?? "",
      domNodeConnected: mountedNode?.isConnected ?? false,
    });
    return () => {
      logGalleryImageDiagnostic("image-unmounted", {
        postId,
        instanceId,
        imageUrl: src,
        currentSrc: mountedNode?.currentSrc || latestCurrentSrc.current,
        domNodeConnected: mountedNode?.isConnected ?? false,
        cleanupKind: mountedNode?.isConnected ? "effect cleanup; DOM node remains connected" : "DOM node removed",
      });
    };
  }, []);

  useEffect(() => {
    logGalleryImageDiagnostic("loading-state", { postId, instanceId, imageUrl: src, status });
  }, [failed, imageState, instanceId, loaded, postId, src, status]);

  useLayoutEffect(() => {
    const image = imageRef.current;
    if (image?.complete && image.naturalWidth > 0) {
      setImageState({ src, status: "loaded" });
    }
  }, [src]);

  function isCurrentImage(event: React.SyntheticEvent<HTMLImageElement>) {
    try {
      return event.currentTarget.currentSrc === new URL(src, document.baseURI).href;
    } catch {
      return false;
    }
  }

  function markLoaded(event: React.SyntheticEvent<HTMLImageElement>) {
    latestCurrentSrc.current = event.currentTarget.currentSrc;
    logGalleryImageDiagnostic("onLoad", {
      postId,
      instanceId,
      imageUrl: src,
      currentSrc: event.currentTarget.currentSrc,
      naturalWidth: event.currentTarget.naturalWidth,
      naturalHeight: event.currentTarget.naturalHeight,
    });
    setImageState({ src, status: "loaded" });
  }

  function markFailed(event: React.SyntheticEvent<HTMLImageElement>) {
    latestCurrentSrc.current = event.currentTarget.currentSrc;
    const ignoredForLoadedImage = event.currentTarget.naturalWidth > 0;
    logGalleryImageDiagnostic("onError", {
      postId,
      instanceId,
      imageUrl: src,
      currentSrc: event.currentTarget.currentSrc,
      naturalWidth: event.currentTarget.naturalWidth,
      ignoredForLoadedImage,
      activeSrcMatches: event.currentTarget.getAttribute("src") === src,
    });
    if (event.currentTarget.getAttribute("src") !== src) return;
    // A late failure from an obsolete request must never hide a decoded image.
    if (ignoredForLoadedImage) return;
    let reason = "network error";
    try {
      const parsed = new URL(src, document.baseURI);
      if (!src || !["http:", "https:"].includes(parsed.protocol)) {
        reason = "invalid or missing URL";
      } else {
        const resources = performance.getEntriesByName(parsed.href) as (PerformanceResourceTiming & { responseStatus?: number })[];
        const status = resources[resources.length - 1]?.responseStatus;
        const extension = parsed.pathname.split(".").pop()?.toLowerCase();
        if (status && status >= 400) reason = `HTTP ${status}`;
        else if (extension === "jxl" || extension === "swf") reason = "unsupported image format";
        else if (status && status >= 200 && status < 400) reason = "image decoding failed";
        else if (isCurrentImage(event)) reason = "image decoding failed (response status unavailable)";
      }
    } catch {
      reason = "invalid or missing URL";
    }
    console.warn("MIRU image failed to load", {
      postId,
      postImageUrl: src,
      reason,
    });
    setImageState({ src, status: "failed" });
  }

  return (
    <div className={`gallery-image-frame ${failed ? "image-failed" : ""}`} style={{ aspectRatio: width > 0 && height > 0 ? `${width} / ${height}` : undefined }}>
      {!failed && <img ref={imageRef} className="gallery-image" src={src} referrerPolicy={imageReferrerPolicy(src)} alt={alt} loading="lazy" decoding="async" onLoad={markLoaded} onError={markFailed} />}
      {failed && <span className="image-error">Image unavailable</span>}
    </div>
  );
}
