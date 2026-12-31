import '../../../css/themes.css';
import '../../../css/layout.css';
import '../../../css/tablist.css';
import '../../../css/header.css';
import '../../../css/nav.css';

import { div, main, footer, p } from '../ui/dom';
import { appStore, authActions } from '../../state/appState';
import { APP_THEMES, EDITOR_THEMES, type AppTheme, type EditorThemeName } from '../../config/config';
import { updateNavActiveState } from './NavBar';
import { createAppHeader } from './header';

const formatThemeName = (theme: string): string => theme
  .split('-')
  .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
  .join(' ');

function createFooterThemeControls(): { element: HTMLElement; destroy: () => void } {
  const controls = div({ className: 'footer-theme-controls', 'aria-label': 'Appearance settings' });
  const appThemeLabel = document.createElement('label');
  appThemeLabel.className = 'footer-theme-control';
  appThemeLabel.append(document.createTextNode('Appearance'));

  const appThemeSelect = document.createElement('select');
  appThemeSelect.className = 'footer-theme-select';
  appThemeSelect.setAttribute('aria-label', 'Application theme');
  APP_THEMES.forEach((theme) => {
    const option = document.createElement('option');
    option.value = theme;
    option.textContent = formatThemeName(theme);
    appThemeSelect.append(option);
  });
  appThemeSelect.addEventListener('change', () => authActions.setTheme(appThemeSelect.value as AppTheme));
  appThemeLabel.append(appThemeSelect);

  const editorThemeLabel = document.createElement('label');
  editorThemeLabel.className = 'footer-theme-control';
  editorThemeLabel.append(document.createTextNode('Editor'));

  const editorThemeSelect = document.createElement('select');
  editorThemeSelect.className = 'footer-theme-select';
  editorThemeSelect.setAttribute('aria-label', 'Editor theme');
  EDITOR_THEMES.forEach((theme) => {
    const option = document.createElement('option');
    option.value = theme;
    option.textContent = formatThemeName(theme);
    editorThemeSelect.append(option);
  });
  editorThemeSelect.addEventListener('change', () => authActions.setEditorTheme(editorThemeSelect.value as EditorThemeName));
  editorThemeLabel.append(editorThemeSelect);

  controls.append(appThemeLabel, editorThemeLabel);

  const sync = (state = appStore.getState()) => {
    appThemeSelect.value = state.theme;
    editorThemeSelect.value = state.editorTheme;
  };
  sync();
  const unsubscribe = appStore.subscribe(sync);

  return { element: controls, destroy: unsubscribe };
}

export function renderLayout(): HTMLElement {
  const container = div({ className: 'app-shell' });
  const contentPane = div({ className: 'app-content-panel' });
  const headerEl = createAppHeader();

  const pageHost = div({ className: 'page-content' });
  const mainEl = main({ className: 'app-main' }, pageHost);
  let mobileEditorTitleRow: HTMLElement | null = null;
  let mobileEditorTitlePlaceholder: Comment | null = null;

  const restoreMobileEditorTitleRow = () => {
    if (mobileEditorTitleRow && mobileEditorTitlePlaceholder?.parentNode) {
      mobileEditorTitlePlaceholder.replaceWith(mobileEditorTitleRow);
    }
    mobileEditorTitleRow = null;
    mobileEditorTitlePlaceholder = null;
  };

  const syncMobileEditorTitleRow = () => {
    if (!mobileEditorTitleRow) {
      const titleRow = pageHost.querySelector<HTMLElement>('.editor-title-row');
      if (titleRow?.parentNode) {
        mobileEditorTitleRow = titleRow;
        mobileEditorTitlePlaceholder = document.createComment('editor title row location');
        titleRow.parentNode.insertBefore(mobileEditorTitlePlaceholder, titleRow);
      }
    }

    if (!mobileEditorTitleRow) return;

    if (mobileEditorTitlePlaceholder?.parentNode && document.fullscreenElement?.contains(mobileEditorTitlePlaceholder)) {
      mobileEditorTitlePlaceholder.parentNode.insertBefore(mobileEditorTitleRow, mobileEditorTitlePlaceholder);
      return;
    }

    if (window.matchMedia('(max-width: 760px)').matches) {
      const mobileHeader = headerEl.querySelector<HTMLElement>('.nav-mobile-header');
      const menuButton = mobileHeader?.querySelector('.nav-toggle');
      if (mobileHeader && menuButton) mobileHeader.insertBefore(mobileEditorTitleRow, menuButton);
      return;
    }

    if (mobileEditorTitlePlaceholder?.parentNode) {
      mobileEditorTitlePlaceholder.replaceWith(mobileEditorTitleRow);
    }
    mobileEditorTitleRow = null;
    mobileEditorTitlePlaceholder = null;
  };

  const themeControls = createFooterThemeControls();
  const footerEl = footer(
    { className: 'app-footer' },
    p({}, 'PicSlate © 2026'),
    themeControls.element
  );

  contentPane.append(headerEl, mainEl, footerEl);
  container.append(contentPane);

  const headerCleanup = (headerEl as HTMLElement & { cleanup?: () => void }).cleanup;

  const onResize = () => syncMobileEditorTitleRow();
  const onFullscreenChange = () => syncMobileEditorTitleRow();
  window.addEventListener('resize', onResize);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  (container as any).__unsubscribe = () => {
    themeControls.destroy();
    headerCleanup?.();
    window.removeEventListener('resize', onResize);
    document.removeEventListener('fullscreenchange', onFullscreenChange);
    restoreMobileEditorTitleRow();
  };
  (container as any).__pageHost = pageHost;
  (container as any).__syncMobileEditorTitleRow = syncMobileEditorTitleRow;
  (container as any).__restoreMobileEditorTitleRow = restoreMobileEditorTitleRow;
  return container;
}

export function renderPageIntoLayout(container: HTMLElement, contentElement: HTMLElement): void {
  const pageHost = (container as any).__pageHost as HTMLElement | undefined;

  if (!pageHost) {
    container.replaceChildren(contentElement);
    return;
  }

  (container as any).__restoreMobileEditorTitleRow?.();
  pageHost.replaceChildren(contentElement);
  updateNavActiveState(window.location.pathname);
  const nav = container.querySelector('.nav-bar');
  nav?.classList.toggle('is-image-studio', window.location.pathname.replace(/\/$/, '') === '/images');
  (container as any).__syncMobileEditorTitleRow?.();
}