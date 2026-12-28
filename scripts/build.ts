/** Builds dist/tui.js (the npm entry) and the offline bundle: that same file plus the manifest OpenCode needs. */
import { $ } from "bun"
import { mkdir, rm } from "node:fs/promises"
import { createSolidTransformPlugin } from "@opentui/solid/bun-plugin"
import pkg from "../package.json"

await rm("dist", { recursive: true, force: true })
const result = await Bun.build({
  entrypoints: ["src/tui.tsx"],
  outdir: "dist",
  target: "bun",
  format: "esm",
  // Everything here is supplied by OpenCode at runtime and must not be bundled twice.
  external: ["@opencode/*", "@opentui/*", "solid-js", "solid-js/*"],
  plugins: [createSolidTransformPlugin()],
})
if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}

const name = `${pkg.name}-offline-${pkg.version}`
const offline = `dist-offline/${pkg.name}`
await rm("dist-offline", { recursive: true, force: true })
await mkdir(offline, { recursive: true })
await Bun.write(`${offline}/tui.js`, Bun.file("dist/tui.js"))
await Bun.write(
  `${offline}/package.json`,
  `${JSON.stringify({ name: pkg.name, version: pkg.version, type: "module", exports: { "./tui": "./tui.js" } }, null, 2)}\n`,
)
await $`cp LICENSE ${offline}/LICENSE`
await $`tar -czf dist-offline/${name}.tar.gz -C dist-offline ${pkg.name}`
console.log(`built dist/tui.js and dist-offline/${name}.tar.gz`)
