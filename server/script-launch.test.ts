import { describe, expect, it } from "vitest";
import { scriptLaunch } from "./script-launch";

const GIT_BASH = "C:\\Program Files\\Git\\bin\\bash.exe";
const win = { platform: "win32" as const, env: { ProgramFiles: "C:\\Program Files" }, exists: (f: string) => f === GIT_BASH };

describe("scriptLaunch", () => {
  it("starts the file itself outside Windows, whatever the interpreter option", () => {
    for (const platform of ["linux", "darwin"] as const) {
      expect(scriptLaunch("/w/scripts/setup.sh", { platform })).toEqual({ command: "/w/scripts/setup.sh", args: [] });
      expect(scriptLaunch("/w/scripts/setup.sh", { platform, interpreter: "zsh" })).toEqual({ command: "/w/scripts/setup.sh", args: [] });
    }
  });

  it("runs a .sh through Git for Windows' bash, with forward slashes", () => {
    expect(scriptLaunch("C:\\w\\scripts\\setup.sh", win)).toEqual({ command: GIT_BASH, args: ["C:/w/scripts/setup.sh"] });
  });

  it("runs a file with no extension through bash too", () => {
    expect(scriptLaunch("C:\\w\\scripts\\setup", win).command).toBe(GIT_BASH);
  });

  it("falls back to bash on the PATH when Git for Windows is not found", () => {
    expect(scriptLaunch("C:\\w\\x.sh", { platform: "win32", env: {}, exists: () => false })).toEqual({ command: "bash", args: ["C:/w/x.sh"] });
  });

  it("finds Git for Windows under ProgramFiles(x86) and LOCALAPPDATA", () => {
    const x86 = "C:\\Program Files (x86)\\Git\\bin\\bash.exe";
    expect(scriptLaunch("a.sh", { platform: "win32", env: { "ProgramFiles(x86)": "C:\\Program Files (x86)" }, exists: (f) => f === x86 }).command).toBe(x86);
    const local = "C:\\Users\\me\\AppData\\Local\\Programs\\Git\\bin\\bash.exe";
    expect(scriptLaunch("a.sh", { platform: "win32", env: { LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" }, exists: (f) => f === local }).command).toBe(local);
  });

  it("starts .exe and .com files directly", () => {
    expect(scriptLaunch("C:\\w\\Tool.EXE", win)).toEqual({ command: "C:\\w\\Tool.EXE", args: [] });
    expect(scriptLaunch("C:\\w\\tool.com", win)).toEqual({ command: "C:\\w\\tool.com", args: [] });
  });

  it("picks PowerShell for .ps1 and cmd.exe for .cmd and .bat", () => {
    expect(scriptLaunch("C:\\w\\a.ps1", win)).toEqual({ command: "powershell.exe", args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "C:\\w\\a.ps1"] });
    expect(scriptLaunch("C:\\w\\a.cmd", win)).toEqual({ command: "cmd.exe", args: ["/d", "/c", "C:\\w\\a.cmd"] });
    expect(scriptLaunch("C:\\w\\a.BAT", win).command).toBe("cmd.exe");
  });

  it("uses script.interpreter on Windows for any file, even an .exe", () => {
    expect(scriptLaunch("C:\\w\\a.py", { ...win, interpreter: "python" })).toEqual({ command: "python", args: ["C:\\w\\a.py"] });
    expect(scriptLaunch("C:\\w\\a.exe", { ...win, interpreter: "wsl.exe" }).command).toBe("wsl.exe");
  });
});
