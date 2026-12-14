export function observeDeferredArtwork(reveal: () => void) {
  return (svg: SVGSVGElement) => {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.unobserve(svg);
      reveal();
    });
    observer.observe(svg);
    return () => observer.disconnect();
  };
}
