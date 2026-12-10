/**
 * VENDORED from web-base `src/services/themes/demo/demoSlug.ts`
 * (hieudt007/web-base, master, fetch 2026-12-10; blob SHA a76313da79ddbf9b5cca459b70f36635b47a599b).
 * Copied verbatim except this header. See src/vendor/README.md.
 */
/** Demo tenant slug of a theme: `<theme>-theme-demo` (host `<theme>-theme-demo.<APP_DOMAIN>`); the default `openc` theme has no demo package. */
export function demoShopSlug(theme: string): string {
  return theme === "openc" ? "openc" : `${theme}-theme-demo`;
}

/** Slugs earlier demo tenants of a theme may still carry: renamed in place to `demoShopSlug(theme)`. */
export function legacyDemoShopSlugs(theme: string): string[] {
  return [`${theme}-demo`, theme].filter((s) => s !== demoShopSlug(theme));
}
