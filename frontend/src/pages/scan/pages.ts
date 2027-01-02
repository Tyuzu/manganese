import { div, span } from '../../components/ui/dom';
import type { ScannedPage } from './types';

export interface ScanPageManagerDependencies {
  container: HTMLElement;
  getPages: () => ScannedPage[];
  getActivePageIndex: () => number;
  setActivePageIndex: (index: number) => void;
  setCameraActive: (active: boolean) => void;
  makeButton: (
    text: string,
    className: string,
    onClick: () => void,
    disabled?: boolean,
  ) => HTMLButtonElement;
  renderAll: () => void;
  updatePageCounter: () => void;
  persistState: () => void;
  setStatus: (message: string) => void;
}

export function createScanPageManager({
  container,
  getPages,
  getActivePageIndex,
  setActivePageIndex,
  setCameraActive,
  makeButton,
  renderAll,
  updatePageCounter,
  persistState,
  setStatus,
}: ScanPageManagerDependencies) {
  function selectPage(index: number) {
    const pages = getPages();
    if (index < 0 || index >= pages.length) return;
    setActivePageIndex(index);
    setCameraActive(false);
    renderAll();
    persistState();
  }

  function deletePage(index: number) {
    const pages = getPages();
    if (index < 0 || index >= pages.length) return;

    const [removedPage] = pages.splice(index, 1);
    const activePageIndex = getActivePageIndex();

    if (!pages.length) {
      setActivePageIndex(-1);
    } else if (index < activePageIndex) {
      setActivePageIndex(activePageIndex - 1);
    } else if (index === activePageIndex) {
      setActivePageIndex(Math.min(index, pages.length - 1));
    }

    if (removedPage) removedPage.dataUrl = '';
    renderAll();
    persistState();
    setStatus('Page removed');
  }

  function movePage(fromIndex: number, toIndex: number) {
    const pages = getPages();
    if (
      fromIndex < 0 || fromIndex >= pages.length
      || toIndex < 0 || toIndex >= pages.length
      || fromIndex === toIndex
    ) return;

    const activePageId = pages[getActivePageIndex()]?.id;
    const [page] = pages.splice(fromIndex, 1);
    if (!page) return;
    pages.splice(toIndex, 0, page);
    setActivePageIndex(pages.findIndex((item) => item.id === activePageId));
    renderAll();
    persistState();
    setStatus(`Moved ${page.name} to position ${toIndex + 1}`);
  }

  function renamePage(index: number) {
    const page = getPages()[index];
    if (!page) return;
    const nextName = window.prompt('Rename page', page.name)?.trim();
    if (!nextName || nextName === page.name) return;
    page.name = nextName;
    renderPageReel();
    persistState();
    setStatus(`Renamed page to ${nextName}`);
  }

  function renderPageReel() {
    const pages = getPages();
    const activePageIndex = getActivePageIndex();
    container.replaceChildren();

    if (!pages.length) {
      container.append(div({ className: 'scan-empty-reel' }, 'Your scanned pages will appear here.'));
      updatePageCounter();
      return;
    }

    pages.forEach((page, index) => {
      const thumbnail = div({
        className: `scan-thumbnail${index === activePageIndex ? ' is-active' : ''}`,
        role: 'button',
        tabindex: '0',
        draggable: 'true',
        'aria-label': `Select page ${index + 1}`,
      });
      const image = document.createElement('img');
      image.src = page.dataUrl;
      image.alt = page.name;
      image.loading = 'lazy';

      const details = div(
        { className: 'scan-thumbnail-details' },
        span({ className: 'scan-thumbnail-name' }, `${index + 1}. ${page.name}`),
        span({ className: 'scan-thumbnail-filter' }, page.filter),
      );
      const actions = div({ className: 'scan-thumbnail-actions' });
      const moveEarlier = makeButton('↑', 'scan-thumbnail-action', () => movePage(index, index - 1), index === 0);
      moveEarlier.setAttribute('aria-label', `Move page ${index + 1} earlier`);
      moveEarlier.title = 'Move earlier';
      const moveLater = makeButton('↓', 'scan-thumbnail-action', () => movePage(index, index + 1), index === pages.length - 1);
      moveLater.setAttribute('aria-label', `Move page ${index + 1} later`);
      moveLater.title = 'Move later';
      const rename = makeButton('✎', 'scan-thumbnail-action', () => renamePage(index));
      rename.setAttribute('aria-label', `Rename page ${index + 1}`);
      rename.title = 'Rename page';
      const remove = makeButton('×', 'scan-thumbnail-action scan-thumbnail-remove', () => deletePage(index));
      remove.setAttribute('aria-label', `Delete page ${index + 1}`);
      remove.title = 'Delete page';
      actions.append(moveEarlier, moveLater, rename, remove);
      thumbnail.append(image, details, actions);

      const onSelect = () => selectPage(index);
      thumbnail.addEventListener('click', (event) => {
        if (!(event.target as HTMLElement).closest('.scan-thumbnail-action')) onSelect();
      });
      thumbnail.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
      });
      thumbnail.addEventListener('dragstart', (event) => {
        if ((event.target as HTMLElement).closest('.scan-thumbnail-action')) {
          event.preventDefault();
          return;
        }
        event.dataTransfer?.setData('text/plain', String(index));
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
        thumbnail.classList.add('is-reordering');
      });
      thumbnail.addEventListener('dragend', () => thumbnail.classList.remove('is-reordering'));
      thumbnail.addEventListener('dragover', (event) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      });
      thumbnail.addEventListener('drop', (event) => {
        event.preventDefault();
        const from = Number(event.dataTransfer?.getData('text/plain'));
        if (Number.isInteger(from)) movePage(from, index);
      });
      container.append(thumbnail);
    });

    updatePageCounter();
  }

  return { renderPageReel, selectPage, deletePage, movePage, renamePage };
}
