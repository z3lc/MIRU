import { useCallback, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Image, LoaderCircle, Search, Upload } from "lucide-react";
import type { BooruPost } from "../../booru";
import { Gallery } from "../../components/Gallery";
import type { Settings } from "../../types/settings";

type IqdbSearchResult = { posts: { post: BooruPost; similarity: number }[]; errors: string[] };
type Props = {
  settings: Settings;
  posts: BooruPost[];
  setPosts: React.Dispatch<React.SetStateAction<BooruPost[]>>;
  favourites: string[];
  saved: string[];
  imageFor: (post: BooruPost) => string;
  openContextMenu: (event: React.MouseEvent, post: BooruPost) => void;
  openContextMenuAt: (x: number, y: number, post: BooruPost) => void;
  setSelected: (post: BooruPost | null) => void;
  toggleFavourite: (post: BooruPost) => void;
};
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export function ReverseImageSearchPage({ settings, posts, setPosts, favourites, saved, imageFor, openContextMenu, openContextMenuAt, setSelected, toggleFavourite }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [filename, setFilename] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [message, setMessage] = useState("");

  const applyResult = useCallback((result: IqdbSearchResult) => {
    setPosts(result.posts.map(({ post, similarity }) => ({ ...post, similarity })));
    setErrors(result.errors);
    setSearched(true);
    setMessage(result.posts.length ? result.posts.length + " matches found" : "No matching posts were found.");
  }, [setPosts]);

  const searchFile = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/") && !/\.(jpe?g|png|gif|webp)$/i.test(file.name)) { setErrors(["Choose a JPEG, PNG, GIF or WebP image."]); return; }
    if (file.size > MAX_IMAGE_BYTES) { setErrors(["Images must be 25 MB or smaller."]); return; }
    setLoading(true); setSearched(false); setErrors([]); setMessage(""); setFilename(file.name);
    try {
      const imageBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || "");
          const separator = dataUrl.indexOf(",");
          if (separator < 0) reject(new Error("Could not encode the selected image."));
          else resolve(dataUrl.slice(separator + 1));
        };
        reader.onerror = () => reject(reader.error || new Error("Could not read the selected image."));
        reader.readAsDataURL(file);
      });
      const result = await invoke<IqdbSearchResult>("iqdb_search_image", { imageBase64, filename: file.name, nsfw: settings.nsfw });
      applyResult(result);
    } catch (error) {
      setErrors([String(error)]); setSearched(true); setPosts([]);
    } finally { setLoading(false); }
  }, [applyResult, settings.nsfw, setPosts]);

  const pickFile = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "gif", "webp"] }],
        pickerMode: "document",
        fileAccessMode: "copy",
      });
      if (typeof selected !== "string") return;
      setLoading(true); setSearched(false); setErrors([]); setMessage("");
      setFilename(selected.split(/[\\/]/).pop() || "Selected image");
      const result = await invoke<IqdbSearchResult>("iqdb_search_file", { path: selected, nsfw: settings.nsfw });
      applyResult(result);
    } catch (error) {
      setErrors([String(error)]); setSearched(true); setPosts([]);
    } finally { setLoading(false); }
  }, [applyResult, settings.nsfw, setPosts]);

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault(); setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void searchFile(file);
  };

  return (
    <section className="reverse-search-page">
      <div className={"reverse-search-dropzone " + (dragging ? "dragging " : "") + (posts.length ? "has-results" : "")}
        onDragEnter={event => { event.preventDefault(); setDragging(true); }}
        onDragOver={event => { event.preventDefault(); setDragging(true); }}
        onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
        onDrop={onDrop}>
        <input ref={inputRef} className="reverse-search-file-input" type="file" accept="image/jpeg,image/png,image/gif,image/webp"
          onChange={event => { const file = event.target.files?.[0]; if (file) void searchFile(file); event.target.value = ""; }} />
        {loading ? (
          <div className="reverse-search-prompt">
            <LoaderCircle className="reverse-search-spinner" aria-hidden="true" />
            <h1>Searching IQDB</h1>
            <p>Finding matches and loading their original posts…</p>
            {filename && <span>{filename}</span>}
          </div>
        ) : (
          <div className="reverse-search-prompt">
            <span className="reverse-search-icon"><Image aria-hidden="true" /></span>
            <h1>{posts.length ? "Search another image" : "Reverse Image Search"}</h1>
            <p>Drag a file or click <button className="reverse-search-inline-upload" onClick={() => inputRef.current?.click()}>here</button> to upload a file.</p>
            {filename && <span>{filename}</span>}
            <small>JPEG, PNG, GIF or WebP · up to 25 MB</small>
            <button className="reverse-search-upload-button" onClick={() => inputRef.current?.click()}><Upload size={16} aria-hidden="true" /> Choose image</button>
          </div>
        )}
      </div>
      <div className="reverse-search-disclosure">
        <Search size={14} aria-hidden="true" />
        <span>Your image is uploaded to public IQDB for matching. IQDB does not index every MIRU provider, so coverage is limited to the sources in its catalogue. MIRU loads supported matches from their original booru so post details, tags and media work normally.</span>
      </div>
      {errors.length > 0 && <div className="reverse-search-errors" role="status">{errors.map((error, index) => <p key={index}>{error}</p>)}</div>}
      {searched && !loading && posts.length === 0 && errors.length === 0 && <div className="reverse-search-empty">{message || "No matching posts were found."}</div>}
      {posts.length > 0 && <>
        <div className="reverse-search-results-heading"><h2>{message}</h2><span>Sorted by IQDB similarity</span></div>
        <Gallery posts={posts} favourites={favourites} saved={saved} settings={settings} imageFor={imageFor} openContextMenu={openContextMenu} openContextMenuAt={openContextMenuAt} setSelected={setSelected} toggleFavourite={toggleFavourite} />
      </>}
    </section>
  );
}
