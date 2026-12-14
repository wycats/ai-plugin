import { onMount } from 'svelte';

export const paper = $state<{ theme: 'light' | 'dark'; mounted: boolean }>({
  theme: 'light', mounted: false,
});

export function mountPaper() {
  onMount(() => {
    paper.theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    paper.mounted = true;
    return () => { paper.mounted = false; };
  });
}

export function togglePaper() {
  paper.theme = paper.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = paper.theme;
  try {
    localStorage.setItem('reading-paper', paper.theme);
  } catch { /* Storage is optional. */ }
}

export function artwork(base: string) {
  return base + '-' + paper.theme + '.png';
}
