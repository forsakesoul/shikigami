/** Asks for one line in the terminal, which is not shown while it is typed. */
export function hidden(ask: string): Promise<string> {
  process.stderr.write(ask);
  const { stdin } = process;
  stdin.setRawMode(true);
  stdin.resume();
  return new Promise((done, stop) => {
    let line = "";
    const end = () => { stdin.setRawMode(false); stdin.pause(); stdin.off("data", on); process.stderr.write("\n"); };
    const on = (d: Buffer) => {
      for (const c of d.toString("utf8").replace(/\x1b\[20[01]~/g, "")) {
        if (c === "\r" || c === "\n") { end(); return done(line); }
        if (c === "\x03") { end(); return stop(Error("cancelled")); }
        line = c === "\x7f" || c === "\b" ? line.slice(0, -1) : line + c;
      }
    };
    stdin.on("data", on);
  });
}
