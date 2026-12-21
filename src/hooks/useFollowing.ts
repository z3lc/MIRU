import { useCallback, useEffect, useState } from "react";

function normaliseArtist(value: string) {
  return value.trim().replace(/^artist:/i, "").replace(/\s+/g, "_").toLowerCase();
}

export function primaryArtist(postArtist: string | undefined) {
  if (!postArtist || postArtist === "unknown") return "";
  return postArtist.split(",")[0].trim();
}

export function useFollowing() {
  const [followedArtists, setFollowedArtists] = useState<string[]>(() => {
    try {
      const value = JSON.parse(localStorage.getItem("miru-followed-artists") || "[]");
      return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem("miru-followed-artists", JSON.stringify(followedArtists));
    window.dispatchEvent(new Event("miru-server-local-change"));
  }, [followedArtists]);

  useEffect(() => {
    const onRemote = (event: Event) => {
      if ((event as CustomEvent<{key:string}>).detail?.key !== "miru-followed-artists") return;
      try {
        const value: unknown = JSON.parse(localStorage.getItem("miru-followed-artists") || "[]");
        setFollowedArtists(Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);
      } catch { setFollowedArtists([]); }
    };
    window.addEventListener("miru-server-storage", onRemote);
    return () => window.removeEventListener("miru-server-storage", onRemote);
  }, []);

  const toggleFollowArtist = useCallback((artist: string) => {
    const clean = normaliseArtist(artist);
    if (!clean || clean === "unknown") return;
    setFollowedArtists(current => current.includes(clean)
      ? current.filter(item => item !== clean)
      : [...current, clean]);
  }, []);

  const isFollowingArtist = useCallback((artist: string) => {
    const clean = normaliseArtist(artist.split(",")[0]);
    return !!clean && followedArtists.includes(clean);
  }, [followedArtists]);

  return { followedArtists, toggleFollowArtist, isFollowingArtist };
}
