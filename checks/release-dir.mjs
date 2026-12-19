// The pinned cf 1.0 writes its Build Output under .cloudflare/output/v1; the
// shared runtime reads .cloudflare/output/v0. Same layout, so point v0 at v1
// when only v1 exists. Nothing in the release is changed or rebuilt.
import { existsSync, symlinkSync } from "node:fs";
import path from "node:path";

const dir = process.env.OSS_RELEASE_DIR;
if (dir) {
  const output = path.join(dir, ".cloudflare", "output");
  if (!existsSync(path.join(output, "v0")) && existsSync(path.join(output, "v1"))) {
    try {
      symlinkSync("v1", path.join(output, "v0"), "dir");
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
}
