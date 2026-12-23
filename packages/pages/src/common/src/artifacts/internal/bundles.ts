import type { Subfolders } from "../../project/structure.js";

// SSR chunks must stay outside the public static directory.
export const serverChunksDir = "ssr";

/** Size validation and both deployment formats must select the same Deno bundles. */
export function getGeneratorBundlePatterns(subfolders: Subfolders): string[] {
  const { assets, renderer, serverBundle, redirectBundle, renderBundle } = subfolders;
  return [
    `${assets}/{${serverBundle},${serverChunksDir},${renderer},${redirectBundle}}/**/*.js`,
    `${assets}/${renderBundle}/_server.*.js`,
  ];
}
