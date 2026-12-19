import type { Settings } from "../types/settings";

export function useSettingsActions(settings:Settings,updateSettings:(patch:Partial<Settings>)=>void,setSettings:(updater:(current:Settings)=>Settings)=>void,tagInput:string,setTagInput:(value:string)=>void) {
  function addBlacklistedTag() {
    const tag = tagInput.trim().toLowerCase().replace(/\s+/g, "_");
    if (!tag) return;
    updateSettings({ blacklistedTags: settings.blacklistedTags.includes(tag) ? settings.blacklistedTags : [...settings.blacklistedTags, tag] });
    setTagInput("");
  }
  function removeBlacklistedTag(tag:string) { updateSettings({ blacklistedTags: settings.blacklistedTags.filter(item => item !== tag) }); }
  function toggleSource(name:string) { setSettings(current => ({ ...current, sources: { ...current.sources, [name]: !current.sources[name] } })); }
  return { addBlacklistedTag, removeBlacklistedTag, toggleSource };
}
