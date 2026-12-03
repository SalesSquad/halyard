import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { APP_ENV_REL_PATH } from "../with-app-env.mjs";

const sourceWrapper = fileURLToPath(new URL("../with-app-env.mjs", import.meta.url));

export function makeAppEnvFixture(t, values) {
  const root = mkdtempSync(join(tmpdir(), "halyard-app-env-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));

  const wrapper = join(root, "scripts", "with-app-env.mjs");
  mkdirSync(dirname(wrapper));
  copyFileSync(sourceWrapper, wrapper);

  if (values !== undefined) {
    const file = join(root, APP_ENV_REL_PATH);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(values));
  }
  return { root, wrapper };
}
