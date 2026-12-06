import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { main, prettierArgs, runPrettier } from "./format-edited-file.mjs";

const PROJECT = "/repo";

function hookInput(filePath: string | undefined) {
  return JSON.stringify({
    hook_event_name: "PostToolUse",
    tool_name: "Write",
    tool_input: filePath === undefined ? {} : { file_path: filePath },
  });
}

// Acceptance criteria from issue #13.
describe("format hook", () => {
  describe("A PostToolUse hook in `.claude/settings.json` runs Prettier with `--ignore-unknown` on each file Claude edits or writes, so files Prettier does not handle (`.sql`, `.sh`) are skipped instead of failing.", () => {
    it("asks Prettier to write the edited file and to ignore unknown file types", () => {
      expect(prettierArgs({ tool_input: { file_path: "/repo/src/a.ts" } }, PROJECT)).toEqual([
        "--write",
        "--ignore-unknown",
        "/repo/src/a.ts",
      ]);
    });

    it("leaves files outside the project alone, including paths that climb out with ..", () => {
      expect(prettierArgs({ tool_input: { file_path: "/elsewhere/a.ts" } }, PROJECT)).toBeNull();
      expect(prettierArgs({ tool_input: { file_path: "/repo/../etc/a.ts" } }, PROJECT)).toBeNull();
    });

    it("does nothing when the tool input has no file path", () => {
      expect(prettierArgs({ tool_input: {} }, PROJECT)).toBeNull();
      expect(prettierArgs({}, PROJECT)).toBeNull();
    });

    it("runs Prettier once for a project file and exits 0", async () => {
      const run = vi.fn(() => ({ status: 0, output: "" }));
      const stderr = vi.fn();
      const code = await main({
        stdin: hookInput("/repo/src/a.ts"),
        projectDir: PROJECT,
        run,
        stderr,
      });
      expect(run).toHaveBeenCalledWith(["--write", "--ignore-unknown", "/repo/src/a.ts"]);
      expect(code).toBe(0);
      expect(stderr).not.toHaveBeenCalled();
    });

    it("reports a Prettier failure without blocking (exit 1, not 2)", async () => {
      const run = vi.fn(() => ({
        status: 2,
        output: "[error] src/a.ts: SyntaxError: ';' expected",
      }));
      const stderr = vi.fn();
      const code = await main({
        stdin: hookInput("/repo/src/a.ts"),
        projectDir: PROJECT,
        run,
        stderr,
      });
      expect(code).toBe(1);
      expect(stderr).toHaveBeenCalledWith(expect.stringContaining("SyntaxError"));
    });

    it("exits 0 without running Prettier for a file outside the project or unreadable input", async () => {
      const run = vi.fn();
      const stderr = vi.fn();
      expect(
        await main({ stdin: hookInput("/elsewhere/a.ts"), projectDir: PROJECT, run, stderr }),
      ).toBe(0);
      expect(await main({ stdin: "not json", projectDir: PROJECT, run, stderr })).toBe(0);
      expect(run).not.toHaveBeenCalled();
    });

    describe("with the real Prettier", () => {
      const dir = mkdtempSync(path.join(tmpdir(), "format-hook-"));
      afterAll(() => rmSync(dir, { recursive: true, force: true }));

      it("formats a TypeScript file", () => {
        const file = path.join(dir, "messy.ts");
        writeFileSync(file, "const   x = {a:1,b:'two'}\n");
        expect(runPrettier(["--write", "--ignore-unknown", file]).status).toBe(0);
        expect(readFileSync(file, "utf8")).toBe('const x = { a: 1, b: "two" };\n');
      });

      it.each(["schema.sql", "deploy.sh"])("skips %s unchanged instead of failing", (name) => {
        const file = path.join(dir, name);
        const text = "SELECT   1 ;  -- left as is\n";
        writeFileSync(file, text);
        expect(runPrettier(["--write", "--ignore-unknown", file]).status).toBe(0);
        expect(readFileSync(file, "utf8")).toBe(text);
      });
    });
  });
});
