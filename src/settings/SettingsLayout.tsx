import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { SettingsSection } from "../types/settings";

const sections: { id: SettingsSection; label: string; icon: string }[] = [
  { id: "appearance", label: "Appearance", icon: "palette" },
  { id: "sources", label: "Sources", icon: "photo_library" },
  { id: "content", label: "Content", icon: "tune" },
  { id: "tags", label: "Tags", icon: "sell" },
  { id: "library", label: "Library", icon: "collections_bookmark" },
  { id: "miru-server", label: "MIRU Server", icon: "dns" },
  { id: "security", label: "Security", icon: "shield" },
  { id: "integrations", label: "Integrations", icon: "extension" },
  { id: "networking", label: "Networking", icon: "lan" },
  { id: "about", label: "About", icon: "info" },
  { id: "updates", label: "Updates", icon: "system_update" },
];

export function SettingsLayout({ section, onSectionChange, children }: { section:SettingsSection; onSectionChange:(section:SettingsSection)=>void; children:ReactNode }) {
  const [developerUnlocked, setDeveloperUnlocked] = useState(false);
  const [aboutClicks, setAboutClicks] = useState(0);
  const [developerToast, setDeveloperToast] = useState("");

  useEffect(() => {
    if (!developerToast) return;
    const timeout = window.setTimeout(() => setDeveloperToast(""), 2600);
    return () => window.clearTimeout(timeout);
  }, [developerToast]);
  const sidebarRef = useRef<HTMLElement>(null);
  const activeButtonRef = useRef<HTMLButtonElement>(null);
  const indicatorRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const sidebar = sidebarRef.current;
    const activeButton = activeButtonRef.current;
    const indicator = indicatorRef.current;
    if (!sidebar || !activeButton || !indicator) return;

    const updateIndicator = () => {
      const sidebarRect = sidebar.getBoundingClientRect();
      const buttonRect = activeButton.getBoundingClientRect();
      const mobile = window.matchMedia("(max-width: 760px)").matches;

      if (mobile) {
        indicator.style.transform = `translateX(${buttonRect.left - sidebarRect.left + sidebar.scrollLeft - 8}px)`;
        indicator.style.width = `${buttonRect.width}px`;
        indicator.style.height = `${buttonRect.height}px`;
      } else {
        indicator.style.transform = `translateY(${buttonRect.top - sidebarRect.top + sidebar.scrollTop}px)`;
        indicator.style.width = "";
        indicator.style.height = `${buttonRect.height}px`;
      }
      indicator.style.opacity = "1";
    };

    updateIndicator();
    const observer = new ResizeObserver(updateIndicator);
    observer.observe(sidebar);
    observer.observe(activeButton);
    sidebar.addEventListener("scroll", updateIndicator, { passive: true });
    window.addEventListener("resize", updateIndicator);
    return () => {
      observer.disconnect();
      sidebar.removeEventListener("scroll", updateIndicator);
      window.removeEventListener("resize", updateIndicator);
    };
  }, [section, developerUnlocked]);

  const navigate = (target: SettingsSection) => {
    onSectionChange(target);
  };

  const handleAboutClick = () => {
    navigate("about");
    if (developerUnlocked) {
      setDeveloperToast("No need, you’re already a developer.");
      return;
    }
    const nextClicks = aboutClicks + 1;
    setAboutClicks(nextClicks);
    if (nextClicks >= 7) {
      setDeveloperUnlocked(true);
      setDeveloperToast("You are now a developer!");
    } else if (nextClicks >= 3) {
      const remaining = 7 - nextClicks;
      setDeveloperToast(`You are now ${remaining} ${remaining === 1 ? "step" : "steps"} away from being a developer.`);
    }
  };

  const visibleSections = developerUnlocked
    ? [...sections, { id: "developer" as SettingsSection, label: "Developer Settings", icon: "code" }]
    : sections;

  return (
    <section className="settings-page">
      <aside className="settings-sidebar" ref={sidebarRef}>
        <div className="settings-nav-indicator" ref={indicatorRef} aria-hidden="true" />
        {visibleSections.map(({ id, label, icon }) => (
          <button
            key={id}
            ref={section === id ? activeButtonRef : undefined}
            aria-label={label}
            title={label}
            aria-current={section === id ? "page" : undefined}
            className={section === id ? "selected" : ""}
            onClick={id === "about" ? handleAboutClick : () => navigate(id)}
          >
            <span className="miru-symbol settings-nav-icon" aria-hidden="true">{icon}</span>
            {label}
          </button>
        ))}
      </aside>
      <div className="settings-main">{children}</div>
      {developerToast && (
        <div className="android-developer-toast" role="status" aria-live="polite">
          <span className="miru-symbol" aria-hidden="true">{developerToast.includes("now a developer") ? "code" : "terminal"}</span>
          <span>{developerToast}</span>
        </div>
      )}
    </section>
  );
}
