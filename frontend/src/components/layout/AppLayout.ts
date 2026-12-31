import '../../../css/themes.css';
import '../../../css/layout.css';
import '../../../css/tablist.css';
import '../../../css/header.css';
import '../../../css/nav.css';

import { div, main, footer, p } from '../ui/dom';
import { appStore } from '../../state/appState';
import { createNavElement } from './NavBar';
import { createAppHeader, createHeaderActions } from './header';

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

  const footerEl = footer(
    { className: 'app-footer' },
    p({}, 'PicSlate © 2026')
  );

  contentPane.append(headerEl, mainEl, footerEl);
  container.append(contentPane);

  const unsubscribe = appStore.subscribe(() => {
    const nextHeaderActions = createHeaderActions();
    const currentHeader = headerEl.querySelector('.header-meta');
    if (currentHeader) {
      currentHeader.replaceWith(nextHeaderActions.element);
    }

    const navShell = headerEl.querySelector('.nav-shell');
    if (navShell) {
      navShell.replaceChildren(createNavElement());
    }
    syncMobileEditorTitleRow();
  });

  const onResize = () => syncMobileEditorTitleRow();
  const onFullscreenChange = () => syncMobileEditorTitleRow();
  window.addEventListener('resize', onResize);
  document.addEventListener('fullscreenchange', onFullscreenChange);
  (container as any).__unsubscribe = () => {
    unsubscribe();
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
  const nav = container.querySelector('.nav-bar');
  nav?.classList.toggle('is-image-studio', window.location.pathname.replace(/\/$/, '') === '/images');
  (container as any).__syncMobileEditorTitleRow?.();
}