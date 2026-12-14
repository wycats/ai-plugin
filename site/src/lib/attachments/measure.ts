export function observeGeometry(elements: Element[], draw: () => void, images: HTMLImageElement[] = []) {
  let frame: number;
  let active = true;
  function schedule() {
    if (!active) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }
  const observer = new ResizeObserver(schedule);
  for (const element of elements) observer.observe(element);
  window.addEventListener('resize', schedule);
  void document.fonts.ready.then(schedule);
  document.fonts.addEventListener('loadingdone', schedule);
  for (const image of images) image.addEventListener('load', schedule);
  schedule();
  return () => {
    active = false;
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener('resize', schedule);
    document.fonts.removeEventListener('loadingdone', schedule);
    for (const image of images) image.removeEventListener('load', schedule);
  };
}
