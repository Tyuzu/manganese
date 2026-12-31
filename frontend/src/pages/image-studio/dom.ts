import { FILTER_DEFINITIONS } from './types';

const createElement = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  attributes: Record<string, string> = {},
): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);

  if (className) element.className = className;

  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }

  return element;
};

const button = (
  label: string,
  action: string,
  variant = '',
): HTMLButtonElement => {
  const element = createElement('button', `ie-button ${variant}`.trim(), {
    type: 'button',
    'data-action': action,
  });

  element.textContent = label;
  return element;
};

const section = (
  title: string,
  content: HTMLElement[],
): HTMLElement => {
  const wrapper = createElement('details', 'ie-section');
  wrapper.open = true;

  const heading = createElement('summary', 'ie-section-title');
  heading.textContent = title;

  const body = createElement('div', 'ie-section-body');
  body.append(...content);
  wrapper.append(heading, body);
  return wrapper;
};

const field = (
  label: string,
  control: HTMLElement,
  className = '',
  valueRole = '',
  value = '',
): HTMLLabelElement => {
  const wrapper = createElement(
    'label',
    `ie-field ${className}`.trim(),
  );

  const title = createElement('span', 'ie-field-label');
  title.textContent = label;

  if (valueRole) {
    title.append(valueLabel(valueRole, value));
  }

  wrapper.append(title, control);
  return wrapper;
};

const rangeControl = (
  role: string,
  min: number,
  max: number,
  value: number,
  step = 1,
): HTMLInputElement => {
  return createElement('input', '', {
    type: 'range',
    min: String(min),
    max: String(max),
    value: String(value),
    step: String(step),
    'data-role': role,
  });
};

const valueLabel = (
  role: string,
  value: string,
): HTMLSpanElement => {
  const element = createElement('span', 'ie-value', {
    'data-role': role,
    'aria-live': 'polite',
  });

  element.textContent = value;
  return element;
};

const buttonRow = (
  ...buttons: HTMLButtonElement[]
): HTMLDivElement => {
  const row = createElement('div', 'ie-button-row');
  row.append(...buttons);
  return row;
};

export function buildImageStudioShell(): HTMLDivElement {
  const root = createElement('div', 'image-studio is-empty');

  // Header
  const header = createElement('header', 'ie-topbar');
  header.setAttribute('aria-label', 'Image studio toolbar');

  const brand = createElement('div', 'ie-brand');
  brand.textContent = 'PIXEL';

  const brandAccent = createElement('span');
  brandAccent.textContent = 'STUDIO';
  brand.append(brandAccent);

  const actions = createElement('div', 'ie-header-actions');

  actions.append(
    button('Open image', 'open'),
    button('Import project', 'import-project'),
  );

  const savedProjects = createElement('select', 'ie-select', {
    'data-role': 'saved-projects',
    'aria-label': 'Saved projects',
  });

  savedProjects.style.width = '150px';

  const savedOption = createElement('option');
  savedOption.value = '';
  savedOption.textContent = 'Saved projects';
  savedProjects.append(savedOption);

  const exportFormat = createElement('select', 'ie-select', {
    'data-role': 'export-format',
    'aria-label': 'Export format',
  });

  exportFormat.style.width = '95px';

  const formats = [
    ['image/png', 'PNG'],
    ['image/jpeg', 'JPEG'],
    ['image/webp', 'WebP'],
    ['image/avif', 'AVIF'],
    ['application/pdf', 'PDF'],
  ];

  for (const [value, label] of formats) {
    const option = createElement('option');
    option.value = value;
    option.textContent = label;
    exportFormat.append(option);
  }

  const fullscreenButton = button('⛶', 'toggle-fullscreen');
  fullscreenButton.className = 'ie-fullscreen-button';
  fullscreenButton.setAttribute('aria-label', 'Enter fullscreen');
  fullscreenButton.title = 'Enter fullscreen';

  const status = createElement('div', 'ie-status-wrap', {
    'data-role': 'tabs-status',
    role: 'status',
    'aria-live': 'assertive',
    'aria-atomic': 'true',
  });

  const loader = createElement('span', 'ie-loader', {
    'data-role': 'loader',
    'aria-label': 'Processing',
  });

  loader.hidden = true;

  const statusText = createElement('span', 'ie-footer-status', {
    'data-role': 'status',
    'aria-live': 'polite',
  });

  statusText.textContent = 'Ready';

  const documentInfo = createElement('span', 'ie-tabs-document-info', {
    'data-role': 'document-info',
  });
  documentInfo.textContent = 'No image open';

  status.append(loader, documentInfo);

  const fileInput = createElement('input', '', {
    type: 'file',
    accept: 'image/*',
    multiple: '',
    hidden: '',
    'data-role': 'file-input',
    'aria-label': 'Choose images',
  });

  const projectInput = createElement('input', '', {
    type: 'file',
    accept: '.json,application/json',
    hidden: '',
    'data-role': 'project-input',
    'aria-label': 'Import project',
  });

  header.append(
    brand,
    actions,
    fullscreenButton,
    fileInput,
    projectInput,
  );

  // Navigation
  const tabs = createElement('nav', 'ie-tabs', {
    'data-role': 'tabs',
    'aria-label': 'Editor tools',
  });

  tabs.append(status);

  // Left sidebar
  const leftSidebar = createElement('aside', 'ie-sidebar left', {
    'aria-label': 'Image tools',
  });

  const leftSidebarHeader = createElement('div', 'ie-sidebar-toggle-bar');
  const leftSidebarLabel = createElement('span', 'ie-sidebar-label');
  leftSidebarLabel.textContent = 'Tools';
  const leftSidebarToggle = button('‹', 'toggle-left-sidebar');
  leftSidebarToggle.className = 'ie-sidebar-toggle';
  leftSidebarToggle.setAttribute('aria-label', 'Minimize left sidebar');
  leftSidebarToggle.setAttribute('aria-expanded', 'true');
  leftSidebarHeader.append(leftSidebarLabel, leftSidebarToggle);
  leftSidebar.append(leftSidebarHeader);

  // Transform
  leftSidebar.append(
    section('Transform', [
      buttonRow(
        button('↶ Rotate', 'rotate-left'),
        button('Rotate ↷', 'rotate-right'),
      ),
      buttonRow(
        button('Flip H', 'flip-x'),
        button('Flip V', 'flip-y'),
      ),
    ]),
  );

  // Crop
  const cropGrid = createElement('div', 'ie-crop-grid');

  const cropFields = [
    ['X', 'crop-x', '0'],
    ['Y', 'crop-y', '0'],
    ['Width', 'crop-width', '1'],
    ['Height', 'crop-height', '1'],
  ];

  for (const [label, role, initial] of cropFields) {
    const input = createElement('input', '', {
      type: 'number',
      min: role === 'crop-x' || role === 'crop-y' ? '0' : '1',
      value: initial,
      'data-role': role,
      'aria-label': `Crop ${label}`,
    });

    cropGrid.append(field(label, input));
  }

  const cropNote = createElement('p', 'ie-small-note');
  cropNote.textContent =
    'Crop coordinates refer to the original image before rotation.';

  leftSidebar.append(
    section('Crop · source pixels', [
      cropGrid,
      buttonRow(
        button('Apply crop', 'apply-crop'),
        button('Reset', 'reset-crop'),
      ),
      cropNote,
    ]),
  );

  // Crop guides
  const cropPresetSelect = createElement('select', 'ie-select', { 'data-role': 'crop-preset', 'aria-label': 'Crop aspect ratio' });
  for (const [value, label] of [['free','Free'],['1:1','Square 1:1'],['4:5','Portrait 4:5'],['16:9','Widescreen 16:9'],['3:2','Photo 3:2'],['2:3','Portrait 2:3']]) {
    const option = createElement('option'); option.value = value; option.textContent = label; cropPresetSelect.append(option);
  }
  const straighten = rangeControl('straighten', -45, 45, 0, 1);
  leftSidebar.append(section('Crop guides', [field('Aspect ratio', cropPresetSelect), field('Straighten', straighten), buttonRow(button('Apply crop preset','apply-crop-preset'))]));

  // Masks
  const maskCheckbox = createElement('input', '', { type: 'checkbox', 'data-role': 'mask-enabled' });
  const maskLabel = createElement('label', 'ie-check');
  maskLabel.append(maskCheckbox, document.createTextNode(' Apply adjustments only to masks'));

  const maskTools = createElement('div', 'ie-button-row');
  for (const [label, action] of [
    ['Brush', 'mask-tool-brush'], ['Gradient', 'mask-tool-gradient'],
    ['Ellipse', 'mask-tool-ellipse'], ['Polygon', 'mask-tool-polygon'],
  ]) maskTools.append(button(label, action));

  const brushSize = rangeControl('brush-size', 2, 200, 32);
  const brushHardness = rangeControl('brush-hardness', 0, 100, 80);
  const brushOpacity = rangeControl('brush-opacity', 1, 100, 100);
  const brushFlow = rangeControl('brush-flow', 1, 100, 100);
  const feather = rangeControl('mask-feather', 0, 100, 0);

  const maskLayers = createElement('div', 'ie-mask-layers', { 'data-role': 'mask-layers' });

  const maskNote = createElement('p', 'ie-small-note');
  maskNote.textContent = 'Layers combine additively. Erase mode subtracts from the active layer.';

  leftSidebar.append(
    section('Masks', [
      maskTools,
      maskLabel,
      field('Size', brushSize, '', 'brush-value', '32 px'),
      field('Hardness', brushHardness, '', 'brush-hardness-value', '80%'),
      field('Opacity', brushOpacity, '', 'brush-opacity-value', '100%'),
      field('Flow', brushFlow, '', 'brush-flow-value', '100%'),
      field('Feather', feather, '', 'mask-feather-value', '0 px'),
      buttonRow(button('Add mask', 'add-mask'), button('Remove', 'remove-mask')),
      maskLayers,
      buttonRow(button('Enable tool', 'toggle-brush'), button('Erase', 'toggle-mask-erase')),
      buttonRow(button('Undo stroke', 'undo-mask-stroke'), button('Invert', 'invert-mask')),
      buttonRow(button('Clear active', 'clear-mask'), button('Remove background', 'remove-background')),
      maskNote,
    ]),
  );

  // View
  const zoom = rangeControl('zoom', 25, 400, 100, 1);

  const zoomLabel = createElement('span', 'ie-field-label');
  zoomLabel.textContent = 'Zoom';

  zoomLabel.append(valueLabel('zoom-value', '100%'));

  const zoomField = createElement('label', 'ie-field');
  zoomField.append(zoomLabel, zoom);

  leftSidebar.append(
    section('View', [
      zoomField,
      buttonRow(
        button('Fit', 'fit'),
        button('50%', 'zoom-50'),
        button('100%', 'zoom-100'),
        button('200%', 'zoom-200'),
      ),
      buttonRow(
        button('Hand tool', 'toggle-hand'),
        button('Loupe', 'toggle-loupe'),
      ),
    ]),
  );

  // Templates
  const templateSelect = createElement('select', 'ie-select', {
    'data-role': 'template-select',
    'aria-label': 'Canvas template',
  });
  for (const [value, label] of [
    ['', 'Choose template'],
    ['instagram-square', 'Instagram · 1080 × 1080'],
    ['instagram-story', 'Instagram Story · 1080 × 1920'],
    ['facebook-post', 'Facebook Post · 1200 × 630'],
    ['youtube-thumbnail', 'YouTube · 1280 × 720'],
    ['a4-print', 'A4 Print · 2480 × 3508'],
    ['letter-print', 'US Letter · 2550 × 3300'],
  ]) {
    const option = createElement('option');
    option.value = value;
    option.textContent = label;
    templateSelect.append(option);
  }

  leftSidebar.append(
    section('Templates', [
      templateSelect,
      buttonRow(button('Apply template', 'apply-template'), button('Reset size', 'reset-template')),
    ]),
  );

  // Workflow
  const workflowNote = createElement('p', 'ie-small-note');
  workflowNote.textContent = 'Shortcuts: V brush, H hand, L loupe, C crop focus, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo, Ctrl/Cmd+E export.';

  leftSidebar.append(
    section('Workflow', [
      buttonRow(button('Undo', 'undo'), button('Redo', 'redo')),
      buttonRow(button('Crop', 'crop-shortcut'), button('Export', 'export')),
      workflowNote,
    ]),
  );

  // Workspace
  const workspace = createElement('main', 'ie-workspace', {
    'aria-label': 'Image editing workspace',
  });

  const toolbar = createElement('div', 'ie-workspace-toolbar');

  const renderInfo = createElement('span', '', {
    'data-role': 'render-info',
  });

  toolbar.append(renderInfo);

  const canvasScroll = createElement('div', 'ie-canvas-scroll', {
    'data-role': 'canvas-scroll',
  });

  const emptyState = createElement('div', 'ie-empty', {
    'data-role': 'empty',
  });

  const emptyTitle = createElement('strong');
  emptyTitle.textContent = 'Upload an image to begin';

  const emptyDescription = createElement('p');
  emptyDescription.textContent =
    'Choose an image or drag and drop it here.';

  const landingFileInput = createElement('input', 'ie-upload-input', {
    type: 'file',
    accept: 'image/*',
    multiple: '',
    'data-role': 'landing-file-input',
    'aria-label': 'Upload image',
  });

  emptyState.append(emptyTitle, emptyDescription, landingFileInput);

  const canvasFrame = createElement('div', 'ie-canvas-frame', {
    'data-role': 'canvas-frame',
  });

  canvasFrame.hidden = true;

  const canvas = createElement('canvas', 'ie-main-canvas', {
    'data-role': 'canvas',
    'aria-label': 'Image editing canvas. Use arrow keys to pan, plus and minus to zoom, and 0 to fit.',
    tabindex: '0',
  });

  const maskOverlay = createElement('canvas', 'ie-mask-overlay', {
    'data-role': 'mask-overlay',
    'aria-hidden': 'true',
  });

  const loupe = createElement('canvas', 'ie-loupe', {
    'data-role': 'loupe',
    'aria-hidden': 'true',
  });
  loupe.width = 160;
  loupe.height = 160;

  canvasFrame.append(canvas, maskOverlay, loupe);
  canvasScroll.append(emptyState, canvasFrame);

  workspace.append(toolbar, canvasScroll);

  // Right sidebar
  const rightSidebar = createElement('aside', 'ie-sidebar right', {
    'aria-label': 'Image adjustments',
  });

  const rightSidebarHeader = createElement('div', 'ie-sidebar-toggle-bar');
  const rightSidebarLabel = createElement('span', 'ie-sidebar-label');
  rightSidebarLabel.textContent = 'Adjust';
  const rightSidebarToggle = button('›', 'toggle-right-sidebar');
  rightSidebarToggle.className = 'ie-sidebar-toggle';
  rightSidebarToggle.setAttribute('aria-label', 'Minimize right sidebar');
  rightSidebarToggle.setAttribute('aria-expanded', 'true');
  rightSidebarHeader.append(rightSidebarLabel, rightSidebarToggle);
  rightSidebar.append(rightSidebarHeader);

  const filterContainer = createElement('div', '', {
    'data-role': 'filter-controls',
  });

  rightSidebar.append(
    section('Adjustments', [
      buttonRow(button('＋ Add adjustment', 'add-adjustment')),
      createElement('div', 'ie-adjustment-list', { 'data-role': 'adjustment-list' }),
      filterContainer,
    ]),
  );

  // Histogram and tone controls
  const histogram = createElement('canvas', 'ie-histogram', { 'data-role': 'histogram', 'aria-label': 'Live image histogram' });
  histogram.width = 260;
  histogram.height = 110;
  const toneControls = ['shadows','highlights','blacks','whites','red','green','blue'].map((role) => rangeControl(role, -100, 100, 0));
  rightSidebar.append(section('Histogram & tone', [
    histogram,
    field('Shadows', toneControls[0]), field('Highlights', toneControls[1]),
    field('Blacks', toneControls[2]), field('Whites', toneControls[3]),
    field('Red channel', toneControls[4]), field('Green channel', toneControls[5]), field('Blue channel', toneControls[6]),
  ]));

  rightSidebar.append(section('Comparison', [
    buttonRow(button('Hold original','hold-original'), button('Split original','toggle-comparison')),
  ]));

  const fontSelect = createElement('select', 'ie-select', { 'data-role': 'text-font', 'aria-label': 'Watermark font' });
  for (const font of ['Inter','Arial','Georgia','Verdana','Times New Roman']) {
    const option = createElement('option'); option.value = font; option.textContent = font; fontSelect.append(option);
  }
  const textColor = createElement('input', '', { type: 'color', 'data-role': 'text-color', value: '#ffffff', 'aria-label': 'Text color' });
  const textOpacity = rangeControl('text-opacity', 0, 100, 100);
  const textStroke = rangeControl('text-stroke', 0, 20, 0);
  const textShadow = rangeControl('text-shadow', 0, 40, 0);

  const textInput = createElement('input', '', {
    type: 'text',
    'data-role': 'text',
    placeholder: 'Enter watermark or caption',
    'aria-label': 'Watermark or caption',
  });

  rightSidebar.append(
    section('Text styling', [
      field('Text', textInput),
      field('Font', fontSelect),
      field('Color', textColor),
      field('Opacity', textOpacity),
      field('Stroke', textStroke),
      field('Shadow', textShadow),
    ]),
  );

  // Export quality
  const quality = rangeControl('quality', 10, 100, 92);

  const qualityLabel = createElement('span', 'ie-field-label');
  qualityLabel.textContent = 'Quality';

  qualityLabel.append(valueLabel('quality-value', '92%'));

  const qualityField = createElement('label', 'ie-field');
  qualityField.append(qualityLabel, quality);

  const qualityNote = createElement('p', 'ie-small-note');
  qualityNote.textContent =
    'Quality affects JPEG, WebP and AVIF. PNG is lossless.';

  rightSidebar.append(
    section('Export quality', [
      field('Format', exportFormat),
      qualityField,
      qualityNote,
      buttonRow(button('Export image', 'export', 'primary')),
    ]),
  );

  // Project
  rightSidebar.append(
    section('Project', [
      savedProjects,
      buttonRow(button('Export project JSON', 'save-project'), button('Share project', 'share-project')),
      buttonRow(button('Delete saved', 'delete-saved-project'), button('Flush all', 'flush-all')),
      buttonRow(
        button('Reset edits', 'reset'),
        button('Close document', 'close'),
      ),
    ]),
  );

  // Tool panels and tab navigation
  const sidebarTabs = createElement('div', 'ie-mobile-sidebar-tabs ie-sidebar-tabs', {
    role: 'tablist',
    'aria-label': 'Image editing tools',
  });

  const sectionByTitle = new Map<string, HTMLElement>();
  for (const sectionElement of [
    ...Array.from(leftSidebar.querySelectorAll<HTMLElement>(':scope > details.ie-section')),
    ...Array.from(rightSidebar.querySelectorAll<HTMLElement>(':scope > details.ie-section')),
  ]) {
    const sectionTitle = sectionElement.querySelector('summary')?.textContent?.trim();
    if (sectionTitle) sectionByTitle.set(sectionTitle, sectionElement);
  }

  const sidebarPanels = [
    { key: 'tools', label: 'Tools', sections: ['Transform', 'View', 'Templates', 'Workflow'] },
    { key: 'crop', label: 'Crop', sections: ['Crop · source pixels', 'Crop guides'] },
    { key: 'masks', label: 'Masks', sections: ['Masks'] },
    { key: 'adjust', label: 'Adjust', sections: ['Adjustments', 'Histogram & tone', 'Comparison'] },
    { key: 'text', label: 'Text', sections: ['Text styling'] },
    { key: 'export', label: 'Export', sections: ['Export quality', 'Project'] },
  ];

  const panels = sidebarPanels.map(({ key, label, sections }, index) => {
    const tabId = `ie-tab-${key}`;
    const panelId = `ie-panel-${key}`;
    const tab = button(label, 'select-sidebar-panel');
    tab.dataset.panel = key;
    tab.id = tabId;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panelId);
    tab.setAttribute('aria-selected', String(index === 0));
    tab.tabIndex = index === 0 ? 0 : -1;
    if (index === 0) tab.classList.add('active');
    sidebarTabs.append(tab);

    const panel = createElement('aside', `ie-sidebar ie-tab-panel${index === 0 ? ' is-active' : ''}`, {
      id: panelId,
      role: 'tabpanel',
      'aria-labelledby': tabId,
      'data-panel': key,
      tabindex: '0',
    });
    panel.setAttribute('aria-label', `${label} panel`);
    panel.hidden = index !== 0;
    for (const sectionTitle of sections) {
      const sectionElement = sectionByTitle.get(sectionTitle);
      if (sectionElement) panel.append(sectionElement);
    }
    return panel;
  });

  leftSidebar.remove();
  rightSidebar.remove();
  sidebarTabs.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const tabs = Array.from(sidebarTabs.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const currentIndex = tabs.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? tabs.length - 1
        : (currentIndex + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[nextIndex]?.focus();
    tabs[nextIndex]?.click();
  });

  const layout = createElement('div', 'ie-layout');
  layout.append(workspace, sidebarTabs, ...panels);

  // Footer
  const footer = createElement('footer', 'ie-footer');

  const engineDescription = createElement('span');
  engineDescription.textContent =
    'Worker rendering · Tiled processing · IndexedDB autosave';

  const engineStatus = createElement('span', '', {
    'data-role': 'engine-status',
    'aria-live': 'polite',
  });

  engineStatus.textContent = 'Checking renderer…';

  footer.append(engineDescription, statusText, engineStatus);

  root.append(header, tabs, layout, footer);

  // Export dialog
  const exportDialog = createElement('dialog', 'ie-export-dialog', {
    'data-role': 'export-dialog',
    'aria-label': 'Export image',
  });

  const exportTitle = createElement('h2');
  exportTitle.textContent = 'Export image';
  const dialogExportFormat = createElement('select', 'ie-select', {
    'data-role': 'dialog-export-format',
    'aria-label': 'Export format',
  });
  for (const [value, label] of [['image/png', 'PNG'], ['image/jpeg', 'JPEG'], ['image/webp', 'WebP'], ['image/avif', 'AVIF'], ['application/pdf', 'PDF']]) {
    const option = createElement('option'); option.value = value; option.textContent = label; dialogExportFormat.append(option);
  }
  const dialogQuality = rangeControl('dialog-quality', 10, 100, 92);
  const dialogActions = buttonRow(button('Cancel', 'close-export-dialog'), button('Export', 'confirm-export', 'primary'));
  exportDialog.append(exportTitle, field('Format', dialogExportFormat), field('Quality', dialogQuality, '', 'dialog-quality-value', '92%'), dialogActions);

  root.append(exportDialog);

  return root;
}

export function buildFilterControls(
  container: HTMLDivElement,
): void {
  const fragment = document.createDocumentFragment();

  for (const definition of FILTER_DEFINITIONS) {
    const wrapper = createElement('label', 'ie-field');

    const header = createElement('span', 'ie-field-label');

    const title = createElement('span');
    title.textContent = definition.label;

    const value = createElement('span', 'ie-value', {
      'data-filter-value': definition.key,
      'aria-live': 'polite',
    });

    value.textContent = '0';

    header.append(title, value);

    const reset = createElement('button', 'ie-filter-reset', {
      type: 'button',
      'data-action': 'reset-filter',
      'data-filter-key': definition.key,
      'aria-label': 'Reset ' + definition.label,
      title: 'Reset ' + definition.label,
    });
    reset.textContent = '↺';
    header.append(reset);

    const input = rangeControl(
      '',
      definition.min,
      definition.max,
      0,
      definition.step,
    );

    input.removeAttribute('data-role');
    input.setAttribute('data-filter', definition.key);
    input.setAttribute('aria-label', definition.label);

    wrapper.append(header, input);
    fragment.append(wrapper);
  }

  container.replaceChildren(fragment);
}

export function selectImageStudioPanel(root: HTMLElement, panelKey: string): string | null {
  const selectedTab = Array.from(root.querySelectorAll<HTMLButtonElement>('.ie-sidebar-tabs [role="tab"]'))
    .find((tab) => tab.dataset.panel === panelKey);
  if (!selectedTab) return null;

  root.querySelectorAll<HTMLButtonElement>('.ie-sidebar-tabs [role="tab"]').forEach((tab) => {
    const selected = tab === selectedTab;
    tab.classList.toggle('active', selected);
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });
  root.querySelectorAll<HTMLElement>('.ie-tab-panel[role="tabpanel"]').forEach((panel) => {
    const selected = panel.id === selectedTab.getAttribute('aria-controls');
    panel.classList.toggle('is-active', selected);
    panel.hidden = !selected;
  });

  return selectedTab.textContent?.trim() ?? null;
}
