/** A shell that exited cleanly (code 0) closes its tab; a failure keeps the tab so the error stays visible. */
export function shouldCloseOnExit(exitCode: number): boolean {
  return exitCode === 0
}
