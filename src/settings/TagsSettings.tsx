import { useState } from "react";
import type { Settings } from "../types/settings";
import "./TagsSettings.css";

type Props = { settings: Settings; updateSettings: (patch: Partial<Settings>) => void; tagInput: string; setTagInput: (value: string) => void; addBlacklistedTag: () => void; removeBlacklistedTag: (tag: string) => void; };

export function TagsSettings({ settings, updateSettings, tagInput, setTagInput, addBlacklistedTag, removeBlacklistedTag }: Props) {
  const [canonical, setCanonical] = useState("");
  const [aliases, setAliases] = useState("");

  const addAliasGroup = () => {
    const tag = canonical.trim().replace(/^[-~]+/, "").toLowerCase();
    const values = [...new Set(aliases.split(/[\s,]+/).map(value => value.trim().replace(/^[-~]+/, "").toLowerCase()).filter(Boolean))]
      .filter(value => value !== tag);
    if (!tag || !values.length) return;
    const existing = settings.tagAliases[tag] ?? [];
    updateSettings({
      tagAliases: {
        ...settings.tagAliases,
        [tag]: [...new Set([...existing, ...values])],
      },
    });
    setCanonical("");
    setAliases("");
  };

  const removeAlias = (tag: string) => {
    const next = { ...settings.tagAliases };
    delete next[tag];
    updateSettings({ tagAliases: next });
  };

  const groups = Object.entries(settings.tagAliases).sort(([a], [b]) => a.localeCompare(b));

  return (
    <>
      <div className="settings-page-heading">
        <span className="settings-eyebrow">SEARCH CUSTOMISATION</span>
        <h1>Tags</h1>
        <p>Teach MIRU alternate spellings and related tags to search together.</p>
      </div>
      <section className="settings-card tag-alias-card">
        <div className="settings-card-heading">
          <div>
            <h2>Tag aliases</h2>
            <p>Searching a tag also searches its aliases. Results from each spelling are combined.</p>
          </div>
        </div>
        <div className="tag-alias-form">
          <label className="md-field md-field--filled">
            <span className="md-field__label">Main tag</span>
            <input value={canonical} onChange={event => setCanonical(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); document.getElementById("tag-alias-values")?.focus(); } }} placeholder="thighhighs" />
          </label>
          <label className="md-field md-field--filled">
            <span className="md-field__label">Also search</span>
            <input id="tag-alias-values" value={aliases} onChange={event => setAliases(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); addAliasGroup(); } }} placeholder="thigh_highs, thighsocks" />
          </label>
          <button type="button" className="primary-button" disabled={!canonical.trim() || !aliases.trim()} onClick={addAliasGroup}>
            <span className="miru-symbol" aria-hidden="true">add</span>
            Add alias
          </button>
        </div>
        <small className="tag-alias-hint">Separate aliases with commas or spaces. The main tag is included automatically.</small>
      </section>
      <section className="settings-card">
        <h2>Tag blacklist</h2>
        <p className="settings-description">Hide posts containing these tags from your search results.</p>
        <div className="blacklist-input">
          <label className="md-field md-field--filled">
            <span className="md-field__label">Tag to block</span>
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
          </label>
          <button disabled={!tagInput.trim()} onClick={addBlacklistedTag}>Add</button>
        </div>
        <div className="blacklist-tags">
          {settings.blacklistedTags.map(tag => (
            <span className="search-tag blacklist-tag" key={tag}>
              {tag}
              <button type="button" className="search-tag-remove" aria-label={`Remove ${tag} from blacklist`} title="Remove tag" onClick={() => removeBlacklistedTag(tag)}>
                <span className="miru-symbol" aria-hidden="true">close</span>
              </button>
            </span>
          ))}
        </div>
        {settings.blacklistedTags.length === 0 && (
          <small className="blacklist-empty">No tags blocked.</small>
        )}
      </section>
      <section className="settings-card tag-alias-list-card">
        <div className="settings-card-heading">
          <div>
            <h2>Your aliases</h2>
            <p>{groups.length} {groups.length === 1 ? "group" : "groups"} configured.</p>
          </div>
        </div>
        {groups.length ? (
          <div className="tag-alias-list">
            {groups.map(([tag, values]) => (
              <div className="tag-alias-row" key={tag}>
                <div className="tag-alias-group">
                  <span className="tag-alias-primary">{tag}</span>
                  <span className="miru-symbol tag-alias-arrow" aria-hidden="true">sync_alt</span>
                  <div className="tag-alias-values">
                    {values.map(value => <span className="search-tag" key={value}>{value}</span>)}
                  </div>
                </div>
                <button type="button" className="tag-alias-remove" aria-label={"Remove aliases for " + tag} title="Remove alias group" onClick={() => removeAlias(tag)}>
                  <span className="miru-symbol" aria-hidden="true">delete</span>
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="tag-alias-empty">No aliases yet. Add a group above to make different tag spellings search together.</p>
        )}
      </section>
    </>
  );
}
