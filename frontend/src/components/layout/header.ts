import {
  button,
  div,
  h1,
  header,
  span,
  // Assuming your dom helper supports select/option; fallback helper shown below if not
} from "../ui/dom";

import { appStore, authActions } from "../../state/appState";
import { navigateTo } from "../../routes/router";
import { createNavElement } from "./NavBar";
import { apiFetch } from "../../api/api";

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

  let isLoggingOut = false;

  const authButton = button({
    type: "button",
    className: "header-action-btn",
    onClick: async () => {
      const { isAuthenticated } = appStore.getState();

      if (!isAuthenticated) {
        authActions.guest();
        navigateTo("/login");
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
        navigateTo("/login");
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

  };

  // Initial render + store subscription
  updateUI();
  const unsubscribe = appStore.subscribe?.(updateUI) ?? (() => {});

  return {
    element: div(
      { className: "header-meta" },
      workspaceBadge,
      authButton
    ),
    destroy: unsubscribe,
  };
}

export function createAppHeader(): HTMLElement {
  const brand = div(
    { className: "brand-block" },
    div({ className: "brand-mark", "aria-hidden": "true" }, "P"),
    div({ className: "brand-copy" }, h1({}, "PicSlate"))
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