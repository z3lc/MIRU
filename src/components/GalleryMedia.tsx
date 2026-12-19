import { useEffect, useRef, useState } from "react";
import type { BooruPost } from "../booru";

export function GalleryMedia({ post, src }: { post: BooruPost; src: string; alt?: string }) {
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
          <img className="gallery-image" src={preview} loading="lazy" decoding="async" alt="" />
          {hovered && !videoFailed && (
            <video
              key={`${post.id}-${post.imageUrl}`}
              className="gallery-image gallery-video-overlay"
              src={post.imageUrl}
              autoPlay muted loop playsInline preload="none"
              onTimeUpdate={event => {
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
        <img className="gallery-image" src={hovered ? post.imageUrl : preview} loading="lazy" decoding="async" alt="" />
      ) : (
        <GalleryImage src={src} alt="" width={post.width} height={post.height} />
      )}

      {isVideo && hovered && videoFailed && <span className="video-error">Video unavailable</span>}
      {isVideo && hovered && !videoFailed && (
        <div className="media-progress"><div className="media-progress-fill" style={{ width: `${progress}%` }} /></div>
      )}
      {isGif && hovered && <div className="media-progress gif-progress"><div className="media-progress-fill" /></div>}
    </div>
  );
}

function GalleryImage({ src, alt, width, height }: { src: string; alt: string; width: number; height: number }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    const image = imageRef.current;
    if (image?.complete) {
      if (image.naturalWidth > 0) setLoaded(true);
      else setFailed(true);
    }
  }, [src]);

  return (
    <div className={`gallery-image-frame ${loaded ? "image-loaded" : ""} ${failed ? "image-failed" : ""}`} style={{ aspectRatio: width > 0 && height > 0 ? `${width} / ${height}` : "1 / 1" }}>
      {!loaded && !failed && <img className="image-loading" src="/loading.webp" alt="" />}
      {!failed && <img ref={imageRef} className="gallery-image" src={src} alt={alt} loading="lazy" decoding="async" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />}
      {failed && <span className="image-error">Image unavailable</span>}
    </div>
  );
}
