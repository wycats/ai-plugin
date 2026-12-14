import type { RouteManifest, VercelConfig } from './types.ts';

export function vercelConfig({ routes }: RouteManifest): VercelConfig {
  return {
    framework: null,
    buildCommand: null,
    installCommand: null,
    outputDirectory: '.',
    cleanUrls: false,
    trailingSlash: false,
    redirects: [
      ...routes.flatMap(route => route.legacyRedirects.map(source => ({
        source, destination: route.publicUrl, permanent: true as const,
      }))),
      { source: '/readings/:slug.html', destination: '/readings/:slug', permanent: true },
    ],
    rewrites: routes.filter(route => route.role !== 'story').map(route => ({
      source: route.publicUrl, destination: '/' + route.physicalFile,
    })),
  };
}
