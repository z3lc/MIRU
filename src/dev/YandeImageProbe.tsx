import { useEffect, useState } from "react";
import type { BooruPost } from "../booru";
import { imageReferrerPolicy, postKey } from "../lib/media";

type Props = { posts: BooruPost[] };
type ProbeEvent = { loaded: boolean; width: number; height: number; currentSrc: string; httpObservation: string };

function observeHttpResponse(url: string, startedAt: number): string {
  const entries = performance.getEntriesByName(url) as (PerformanceResourceTiming & { responseStatus?: number })[];
  const matching = entries.filter(entry => entry.startTime >= startedAt - 1);
  const entry = matching[matching.length - 1];

  if (!entry) return "No new Resource Timing entry (cached or timing unavailable)";
  if (entry.responseEnd <= 0) return `Request timing entry present; no completed response timing (status ${entry.responseStatus || "unavailable"})`;
  return `Response completed; HTTP status ${entry.responseStatus || "not exposed"}; responseEnd ${entry.responseEnd.toFixed(1)}ms`;
}

function ProbeImage({ label, postId, url, runId }: { label: string; postId: number; url: string; runId: number }) {
  const [event, setEvent] = useState<ProbeEvent | null>(null);
  const [startedAt] = useState(() => performance.now());
  const referrerPolicy = imageReferrerPolicy(url);

  useEffect(() => {
    console.info("[MIRU image probe] image-started", {
      runId,
      postId,
      label,
      url,
      referrerPolicy,
      startedAt,
    });
  }, [label, postId, referrerPolicy, runId, startedAt, url]);

  function report(loaded: boolean, image: HTMLImageElement) {
    const result: ProbeEvent = {
      loaded,
      width: image.naturalWidth,
      height: image.naturalHeight,
      currentSrc: image.currentSrc,
      httpObservation: observeHttpResponse(url, startedAt),
    };
    setEvent(result);
    console.info("[MIRU image probe] image-result", {
      runId,
      postId,
      label,
      url,
      currentSrc: image.currentSrc,
      referrerPolicy: image.referrerPolicy,
      event: loaded ? "onLoad" : "onError",
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      httpObservation: result.httpObservation,
    });
  }

  return (
    <article style={{ minWidth: 220, maxWidth: 280, overflow: "hidden", padding: 8, border: "1px solid #625c70", borderRadius: 6 }}>
      <strong>{label}</strong>
      <div style={{ height: 110, margin: "6px 0", background: "#17131f", display: "grid", placeItems: "center" }}>
        <img
          key={`${runId}:${url}`}
          src={url}
          referrerPolicy={referrerPolicy}
          alt={`Probe: ${label}`}
          onLoad={event => report(true, event.currentTarget)}
          onError={event => report(false, event.currentTarget)}
          style={{ display: "block", maxWidth: "100%", maxHeight: 110, objectFit: "contain" }}
        />
      </div>
      <div>{event ? `${event.loaded ? "Loaded" : "onError"} · ${event.width}×${event.height}` : "Waiting for image event…"}</div>
      <div>{event?.httpObservation ?? "HTTP response: waiting for image event"}</div>
      <code style={{ display: "block", overflowWrap: "anywhere", marginTop: 5 }}>{url || "URL missing"}</code>
    </article>
  );
}

export function YandeImageProbe({ posts }: Props) {
  const yandePosts = posts.filter(post => post.source === "Yande.re" && post.sampleUrl && post.imageUrl && post.previewUrl);
  const danbooruPosts = posts.filter(post => post.source === "Danbooru" && post.imageUrl);
  const [yandeId, setYandeId] = useState("");
  const [danbooruId, setDanbooruId] = useState("");
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    if (!yandePosts.some(post => String(post.id) === yandeId)) setYandeId(String(yandePosts[0]?.id ?? ""));
    if (!danbooruPosts.some(post => String(post.id) === danbooruId)) setDanbooruId(String(danbooruPosts[0]?.id ?? ""));
  }, [posts, yandeId, danbooruId]);

  const yande = yandePosts.find(post => String(post.id) === yandeId);
  const danbooru = danbooruPosts.find(post => String(post.id) === danbooruId);

  return (
    <details style={{ position: "fixed", right: 12, bottom: 12, zIndex: 10000, maxWidth: "min(960px, calc(100vw - 24px))", maxHeight: "80vh", overflow: "auto", padding: 10, color: "#f3effa", background: "#211c2beF", border: "1px solid #777083", borderRadius: 8, font: "12px sans-serif" }}>
      <summary style={{ cursor: "pointer", fontWeight: 700 }}>Development image probe</summary>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, padding: "10px 0" }}>
        <label>Yande.re post&nbsp;
          <select value={yandeId} onChange={event => { setYandeId(event.target.value); setRunId(0); }}>
            {yandePosts.map(post => <option key={postKey(post)} value={post.id}>{post.id} · {post.tags.slice(0, 2).join(" ")}</option>)}
          </select>
        </label>
        <label>Danbooru control&nbsp;
          <select value={danbooruId} onChange={event => { setDanbooruId(event.target.value); setRunId(0); }}>
            {danbooruPosts.map(post => <option key={postKey(post)} value={post.id}>{post.id} · {post.tags.slice(0, 2).join(" ")}</option>)}
          </select>
        </label>
        <button disabled={!yande || !danbooru} onClick={() => setRunId(value => value + 1)}>Test selected posts</button>
        <span>Choose a visibly working Danbooru post for the control.</span>
      </div>
      {!yandePosts.length && <p>Search with source set to All and include a Yande.re result to populate this probe.</p>}
      {yande && danbooru && runId > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <ProbeImage key={`${runId}:sample:${yande.id}:${yande.sampleUrl}`} runId={runId} postId={yande.id} label="Yande.re sampleUrl" url={yande.sampleUrl} />
          <ProbeImage key={`${runId}:original:${yande.id}:${yande.imageUrl}`} runId={runId} postId={yande.id} label="Yande.re original file_url" url={yande.imageUrl} />
          <ProbeImage key={`${runId}:preview:${yande.id}:${yande.previewUrl}`} runId={runId} postId={yande.id} label="Yande.re previewUrl" url={yande.previewUrl} />
          <ProbeImage key={`${runId}:danbooru:${danbooru.id}:${danbooru.imageUrl}`} runId={runId} postId={danbooru.id} label="Danbooru working control · original" url={danbooru.imageUrl} />
        </div>
      )}
    </details>
  );
}
