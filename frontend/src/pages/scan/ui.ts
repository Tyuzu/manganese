import {
  button,
  createRangeSlider,
  div,
  p,
  span,
} from '../../components/ui/dom';

export function createScanUiHelpers() {
  const textElement = (text: string, className = '') => p({ className }, text);

  const makeButton = (
    text: string,
    className: string,
    onClick: () => void,
    disabled = false,
  ) => button({
    type: 'button',
    className,
    disabled,
    onclick: onClick,
  }, text);

  const makeSectionTitle = (text: string) =>
    p({ className: 'scan-section-title' }, text);

  const makePresetButton = (
    text: string,
    selected: boolean,
    onClick: () => void,
  ) => makeButton(text, `scan-preset${selected ? ' is-selected' : ''}`, onClick);

  const makeSlider = (
    title: string,
    value: number,
    min: number,
    max: number,
    onChange: (value: number) => void,
  ) => createRangeSlider({
    title,
    value,
    min,
    max,
    onChange,
    valueSuffix: '%',
  });

  const makeStatusCard = (title: string, value: string) => div(
    { className: 'scan-info-item' },
    span({ className: 'scan-info-label' }, title),
    span({ className: 'scan-info-value' }, value),
  );

  return {
    textElement,
    makeButton,
    makeSectionTitle,
    makePresetButton,
    makeSlider,
    makeStatusCard,
  };
}
