import type { ScannerPageItem } from './types';
import { createId } from './utils';

export interface PdfPageOperationDependencies {
  getPages: () => ScannerPageItem[];
  getSelectedPageIndex: () => number;
  setSelectedPageIndex: (index: number) => void;
  getActivePage: () => ScannerPageItem | null;
  refresh: () => void;
  showToast: (message: string, variant?: 'success') => void;
}

export function createPdfPageOperations({
  getPages,
  getSelectedPageIndex,
  setSelectedPageIndex,
  getActivePage,
  refresh,
  showToast,
}: PdfPageOperationDependencies) {
  function selectPage(index: number) {
    const pages = getPages();
    if (index < 0 || index >= pages.length) return;

    setSelectedPageIndex(index);
    refresh();
  }

  function movePage(index: number, direction: -1 | 1) {
    const pages = getPages();
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;

    [pages[index], pages[target]] = [pages[target], pages[index]];
    setSelectedPageIndex(target);
    refresh();
  }

  function deletePage(index: number) {
    const pages = getPages();
    if (pages.length <= 1) {
      showToast('At least one page is required');
      return;
    }

    pages.splice(index, 1);
    const selectedPageIndex = getSelectedPageIndex();

    if (selectedPageIndex === index) {
      setSelectedPageIndex(Math.min(index, pages.length - 1));
    } else if (selectedPageIndex > index) {
      setSelectedPageIndex(selectedPageIndex - 1);
    }

    refresh();
  }

  function insertBlankPage() {
    const pages = getPages();
    const insertIndex = pages.length === 0
      ? 0
      : getSelectedPageIndex() + 1;
    const page: ScannerPageItem = {
      id: createId('page'),
      title: `Page ${pages.length + 1} (Blank)`,
      rotation: 0,
      sourcePageIndex: getActivePage()?.sourcePageIndex,
      isBlank: true,
    };

    pages.splice(insertIndex, 0, page);
    setSelectedPageIndex(insertIndex);
    refresh();
    showToast('Blank page inserted', 'success');
  }

  function duplicatePage() {
    const current = getActivePage();
    if (!current) return;

    const pages = getPages();
    const insertIndex = getSelectedPageIndex() + 1;
    const duplicate: ScannerPageItem = {
      ...current,
      id: createId('page'),
      title: `${current.title} (Copy)`,
    };

    pages.splice(insertIndex, 0, duplicate);
    setSelectedPageIndex(insertIndex);
    refresh();
    showToast('Page duplicated', 'success');
  }

  function rotateActivePage() {
    const page = getActivePage();
    if (!page) return;

    page.rotation = (page.rotation + 90) % 360;
    refresh();
  }

  return {
    selectPage,
    movePage,
    deletePage,
    insertBlankPage,
    duplicatePage,
    rotateActivePage,
  };
}
