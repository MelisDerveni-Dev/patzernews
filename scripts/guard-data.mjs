// Claude Code PreToolUse hook for Write/Edit.
// Blocks any agent from writing into data/ (the collector pool and the fetched-URL log),
// so the evidence the validator trusts can only come from code.
export const isProtected = (path) => /(^|[\\/])data[\\/]/.test(String(path));

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  let input = '';
  process.stdin.on('data', (c) => (input += c)).on('end', () => {
    let path = '';
    try { path = JSON.parse(input)?.tool_input?.file_path ?? ''; } catch {}
    if (isProtected(path)) {
      process.stderr.write('Blocked: data/ is written only by the collector and the fetch-log hook. Agents may read it, not write it.');
      process.exit(2); // exit 2 = deny the tool call; stderr is shown to the agent
    }
  });
}
