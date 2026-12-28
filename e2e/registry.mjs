// A one-package npm registry, so "plugins": ["opencode-context-map"] installs our `npm pack` output.
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { execFileSync } from "node:child_process"

const tarball = process.env.TARBALL
const port = Number(process.env.REGISTRY_PORT ?? 4998)
const bytes = readFileSync(tarball)
const manifest = JSON.parse(execFileSync("tar", ["-xzOf", tarball, "package/package.json"]).toString())
const dist = {
  tarball: `http://127.0.0.1:${port}/tarball.tgz`,
  shasum: createHash("sha1").update(bytes).digest("hex"),
  integrity: `sha512-${createHash("sha512").update(bytes).digest("base64")}`,
}

createServer((req, res) => {
  console.log(req.url)
  if (req.url === "/tarball.tgz") return res.end(bytes)
  if (decodeURIComponent(req.url.split("?")[0]) !== `/${manifest.name}`) {
    res.statusCode = 404
    return res.end("{}")
  }
  res.setHeader("content-type", "application/json")
  res.end(
    JSON.stringify({
      name: manifest.name,
      "dist-tags": { latest: manifest.version },
      versions: { [manifest.version]: { ...manifest, dist } },
      time: { [manifest.version]: "2026-01-01T00:00:00.000Z" },
    }),
  )
}).listen(port, "127.0.0.1", () => console.log("registry ready"))
