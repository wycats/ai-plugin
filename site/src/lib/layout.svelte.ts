export const layout = $state<{ noteLayout: 'margin' | 'inline' }>({ noteLayout: 'inline' });

export function measureLayout(main: HTMLElement | null) {
  let margin = false;
  if (main) {
    const style = getComputedStyle(main);
    const available = Math.min(1180, document.documentElement.clientWidth)
      - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    margin = available >= Math.max(1020, parseFloat(getComputedStyle(document.body).fontSize) * 43);
  }
  layout.noteLayout = margin ? 'margin' : 'inline';
  document.body.dataset.noteLayout = layout.noteLayout;
  return margin;
}

export function observeToolsHeight(tools: HTMLElement) {
  const measure = () => document.documentElement.style.setProperty(
    '--tools-height', tools.getBoundingClientRect().height + 'px'
  );
  const observer = new ResizeObserver(measure);
  observer.observe(tools);
  measure();
  return () => observer.disconnect();
}

export function fitHeading(heading: HTMLElement) {
  const close = heading.querySelector('button')!;
  const measure = () => {
    if (!heading.closest('dialog')?.open) return;
    heading.style.setProperty('--close-clearance', close.getBoundingClientRect().height + 14 + 'px');
    if (heading.classList.contains('contents-heading')) {
      heading.closest('dialog')!.style.setProperty('--contents-heading-height', heading.getBoundingClientRect().height + 'px');
    }
  };
  const observer = new ResizeObserver(measure);
  observer.observe(close);
  observer.observe(heading);
  return { measure, destroy: () => observer.disconnect() };
}
