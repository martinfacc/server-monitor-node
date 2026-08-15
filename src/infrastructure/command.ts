import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
export async function runCommand(
  command: string,
  args: string[],
  timeout = 8000,
): Promise<string> {
  const { stdout } = await run(command, args, {
    timeout,
    windowsHide: true,
    maxBuffer: 4 * 1024 * 1024,
  });
  return stdout;
}
