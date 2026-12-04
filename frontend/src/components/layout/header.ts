import {
  button,
  div,
  h1,
  header,
  span,
  // Assuming your dom helper supports select/option; fallback helper shown below if not
} from "../ui/dom";

import { appStore, authActions } from "../../state/appState";
import { router } from "../../main";
import {
  APP_THEMES,
  EDITOR_THEMES,
  type AppTheme,
  type EditorThemeName,
} from "../../config/config";
import { createNavElement } from "./NavBar";
import { apiFetch } from "../../api/api";

const isAppTheme = (val: string): val is AppTheme =>
  (APP_THEMES as readonly string[]).includes(val);

const isEditorTheme = (val: string): val is EditorThemeName =>
  (EDITOR_THEMES as readonly string[]).includes(val);

function formatThemeName(theme: string): string {
  return theme
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function createOptionGroup(label: string, themes: readonly string[]): HTMLOptGroupElement {
  const group = document.createElement("optgroup");
  group.label = label;

  themes.forEach((theme) => {
    const option = document.createElement("option");
    option.value = theme;
    option.textContent = formatThemeName(theme);
    group.appendChild(option);
  });

  return group;
}

function createThemeSelector(): {
  element: HTMLElement;
  sync: (theme?: string, editorTheme?: string) => void;
} {
  const themeSelect = document.createElement("select");
  themeSelect.className = "header-theme-select";
  themeSelect.setAttribute("aria-label", "Select application theme");

  // Group themes clearly if APP_THEMES and EDITOR_THEMES are distinct,
  // or deduplicate if they share identical keys.
  const uniqueThemes = [...new Set([...APP_THEMES, ...EDITOR_THEMES])];
  
  if (APP_THEMES.length > 0 && EDITOR_THEMES.length > 0) {
    themeSelect.append(
      createOptionGroup("Interface", APP_THEMES),
      createOptionGroup("Editor", EDITOR_THEMES)
    );
  } else {
    uniqueThemes.forEach((theme) => {
      const option = document.createElement("option");
      option.value = theme;
      option.textContent = formatThemeName(theme);
      themeSelect.appendChild(option);
    });
  }

  themeSelect.addEventListener("change", () => {
    const { value } = themeSelect;
    if (isAppTheme(value)) authActions.setTheme(value);
    if (isEditorTheme(value)) authActions.setEditorTheme(value);
  });

  const sync = (theme?: string, editorTheme?: string) => {
    const active = theme || editorTheme || APP_THEMES[0];
    if (uniqueThemes.includes(active as never)) {
      themeSelect.value = active;
    }
  };

  return {
    element: div({ className: "header-theme-select-wrap" }, themeSelect),
    sync,
  };
}

export function createHeaderActions(): {
  element: HTMLElement;
  destroy: () => void;
} {
  const userNameNode = document.createTextNode("");
  const workspaceBadge = span(
    { className: "workspace-badge" },
    span({ className: "workspace-dot" }),
    userNameNode
  );

  const themeSelector = createThemeSelector();
  let isLoggingOut = false;

  const authButton = button({
    type: "button",
    className: "header-action-btn",
    onClick: async () => {
      const { isAuthenticated } = appStore.getState();

      if (!isAuthenticated) {
        authActions.guest();
        router.navigate("/login");
        return;
      }

      if (isLoggingOut) return;
      isLoggingOut = true;
      authButton.setAttribute("disabled", "true");
      authButton.textContent = "Logging out...";

      try {
        await apiFetch("/logout", { method: "POST" });
      } finally {
        isLoggingOut = false;
        authButton.removeAttribute("disabled");
        authActions.logout();
        router.navigate("/login");
      }
    },
  });

  // Reactive state synchronization
  const updateUI = (state = appStore.getState()) => {
    userNameNode.textContent = state.isAuthenticated
      ? state.handle || "Creator"
      : "Guest";

    if (!isLoggingOut) {
      authButton.textContent = state.isAuthenticated ? "Logout" : "Login";
    }

    themeSelector.sync(state.theme, state.editorTheme);
  };

  // Initial render + store subscription
  updateUI();
  const unsubscribe = appStore.subscribe?.(updateUI) ?? (() => {});

  return {
    element: div(
      { className: "header-meta" },
      workspaceBadge,
      themeSelector.element,
      authButton
    ),
    destroy: unsubscribe,
  };
}

export function createAppHeader(): HTMLElement {
  const brand = div(
    { className: "brand-block" },
    div({ className: "brand-mark", "aria-hidden": "true" }, "P"),
    div({ className: "brand-copy" }, h1({}, "PixelForge Studio"))
  );

  const actions = createHeaderActions();

  const headerEl = header(
    { className: "app-header" },
    div({ className: "brand-row" }, brand, actions.element),
    div({ className: "nav-shell" }, createNavElement())
  );

  // Attach cleanup hook if your router/DOM manager supports lifecycle disposal
  (headerEl as HTMLElement & { cleanup?: () => void }).cleanup = actions.destroy;

  return headerEl;
}