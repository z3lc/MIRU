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
let galleryImageObserver: IntersectionObserver | null = null;
const galleryImageSubscribers = new Map<Element, (visible: boolean) => void>();

function observeGalleryImage(element: Element, onVisibilityChange: (visible: boolean) => void) {
  if (typeof IntersectionObserver === "undefined") {
    onVisibilityChange(true);
    return () => {};
  }
  if (!galleryImageObserver) {
    galleryImageObserver = new IntersectionObserver(entries => {
      for (const entry of entries) galleryImageSubscribers.get(entry.target)?.(entry.isIntersecting);
    }, { rootMargin: "300px 0px" });
  }
  galleryImageSubscribers.set(element, onVisibilityChange);
  galleryImageObserver.observe(element);
  return () => {
    galleryImageSubscribers.delete(element);
    galleryImageObserver?.unobserve(element);
    if (galleryImageSubscribers.size === 0) {
      galleryImageObserver?.disconnect();
      galleryImageObserver = null;
    }
  };
}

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
          inViewport ? <video
            className="gallery-image"
            src={src}
            muted loop playsInline
            preload={hovered ? "auto" : "none"}
            autoPlay={hovered}
            onTimeUpdate={handleVideoTimeUpdate}
          /> : null
        ) : (
          <>
            {inViewport && <img draggable={false} className="gallery-image" src={preview} referrerPolicy={imageReferrerPolicy(preview)} loading="lazy" decoding="async" alt="" onLoad={event => logDirectImageEvent("onLoad", post.id, preview, event)} onError={event => logDirectImageEvent("onError", post.id, preview, event)} />}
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
        inViewport ? <img draggable={false} className="gallery-image" src={hovered ? fullImage : preview} referrerPolicy={imageReferrerPolicy(hovered ? fullImage : preview)} loading="lazy" decoding="async" alt="" onLoad={event => logDirectImageEvent("onLoad", post.id, hovered ? fullImage : preview, event)} onError={event => logDirectImageEvent("onError", post.id, hovered ? fullImage : preview, event)} /> : null
      ) : (
        <GalleryImage key={src} src={src} fallbackSources={[post.sampleUrl, post.imageUrl]} alt="" width={post.width} height={post.height} postId={post.id} />
      )}
      {isVideo && hovered && inViewport && videoFailed && <span className="video-error">Video unavailable</span>}
      {isVideo && hovered && inViewport && !videoFailed && (
        <div className="media-progress"><div className="media-progress-fill video-progress-fill" ref={progressFillRef} /></div>
      )}
      {isGif && hovered && inViewport && <div className="media-progress gif-progress"><div className="media-progress-fill" /></div>}
    </div>
  );
}

function GalleryImage({ src, fallbackSources, alt, width, height, postId }: { src: string; fallbackSources: string[]; alt: string; width: number; height: number; postId: number }) {
  const instanceId = useId();
  const candidates = Array.from(new Set([src, ...fallbackSources]
    .filter(Boolean)
    .map(url => displayMediaUrl(url))));
  const [sourceIndex, setSourceIndex] = useState(0);
  const activeSrc = candidates[sourceIndex] ?? src;
  const [imageState, setImageState] = useState<{ src: string; status: "loaded" | "failed" } | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [inViewport, setInViewport] = useState(false);
  const latestCurrentSrc = useRef("");
  const loaded = imageState?.src === activeSrc && imageState.status === "loaded";
  const failed = imageState?.src === activeSrc && imageState.status === "failed";
  const status = failed ? "failed" : loaded ? "loaded" : "loading";

  useEffect(() => {
    setSourceIndex(0);
    setImageState(null);
  }, [src]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    return observeGalleryImage(frame, setInViewport);
  }, []);

  useEffect(() => {
    const mountedNode = imageRef.current;
    if (!mountedNode) return;
    logGalleryImageDiagnostic("image-mounted", {
      postId,
      instanceId,
      imageUrl: activeSrc,
      currentSrc: mountedNode.currentSrc,
      domNodeConnected: mountedNode.isConnected,
    });
    return () => {
      logGalleryImageDiagnostic("image-unmounted", {
        postId,
        instanceId,
        imageUrl: activeSrc,
        currentSrc: mountedNode.currentSrc || latestCurrentSrc.current,
        domNodeConnected: mountedNode.isConnected,
        cleanupKind: mountedNode.isConnected ? "effect cleanup; DOM node remains connected" : "DOM node removed",
      });
    };
  }, [activeSrc, inViewport, instanceId, postId]);

  useEffect(() => {
    logGalleryImageDiagnostic("loading-state", { postId, instanceId, imageUrl: activeSrc, status, sourceIndex });
  }, [activeSrc, failed, imageState, instanceId, loaded, postId, sourceIndex, status]);

  useLayoutEffect(() => {
    const image = imageRef.current;
    if (image?.complete && image.naturalWidth > 0) {
      setImageState({ src: activeSrc, status: "loaded" });
    }
  }, [activeSrc, inViewport]);

  function markLoaded(event: React.SyntheticEvent<HTMLImageElement>) {
    latestCurrentSrc.current = event.currentTarget.currentSrc;
    logGalleryImageDiagnostic("onLoad", {
      postId,
      instanceId,
      imageUrl: activeSrc,
      currentSrc: event.currentTarget.currentSrc,
      naturalWidth: event.currentTarget.naturalWidth,
      naturalHeight: event.currentTarget.naturalHeight,
      sourceIndex,
    });
    setImageState({ src: activeSrc, status: "loaded" });
  }

  function markFailed(event: React.SyntheticEvent<HTMLImageElement>) {
    latestCurrentSrc.current = event.currentTarget.currentSrc;
    const ignoredForLoadedImage = event.currentTarget.naturalWidth > 0;
    logGalleryImageDiagnostic("onError", {
      postId,
      instanceId,
      imageUrl: activeSrc,
      currentSrc: event.currentTarget.currentSrc,
      naturalWidth: event.currentTarget.naturalWidth,
      ignoredForLoadedImage,
      sourceIndex,
      fallbackCount: candidates.length,
    });
    if (event.currentTarget.getAttribute("src") !== activeSrc || ignoredForLoadedImage) return;

    if (sourceIndex + 1 < candidates.length) {
      const nextIndex = sourceIndex + 1;
      logGalleryImageDiagnostic("image-fallback", {
        postId,
        failedUrl: activeSrc,
        fallbackUrl: candidates[nextIndex],
        sourceIndex: nextIndex,
      });
      setImageState(null);
      setSourceIndex(nextIndex);
      return;
    }

    let reason = "network error";
    try {
      const parsed = new URL(activeSrc, document.baseURI);
      if (!activeSrc || !["http:", "https:"].includes(parsed.protocol)) {
        reason = "invalid or missing URL";
      } else {
        const resources = performance.getEntriesByName(parsed.href) as (PerformanceResourceTiming & { responseStatus?: number })[];
        const responseStatus = resources[resources.length - 1]?.responseStatus;
        const extension = parsed.pathname.split(".").pop()?.toLowerCase();
        if (responseStatus && responseStatus >= 400) reason = `HTTP ${responseStatus}`;
        else if (extension === "jxl" || extension === "swf") reason = "unsupported image format";
        else if (responseStatus && responseStatus >= 200 && responseStatus < 400) reason = "image decoding failed";
      }
    } catch {
      reason = "invalid or missing URL";
    }
    console.warn("MIRU image failed to load", { postId, postImageUrl: activeSrc, reason });
    setImageState({ src: activeSrc, status: "failed" });
  }

  return (
    <div ref={frameRef} className={`gallery-image-frame ${failed ? "image-failed" : ""}`} style={{ aspectRatio: width > 0 && height > 0 ? `${width} / ${height}` : undefined }}>
      {!failed && inViewport && <img ref={imageRef} draggable={false} className="gallery-image" src={activeSrc} referrerPolicy={imageReferrerPolicy(activeSrc)} alt={alt} loading="lazy" decoding="async" onLoad={markLoaded} onError={markFailed} />}
      {failed && <span className="image-error">Image unavailable</span>}
    </div>
  );
}
