import { memo, type ReactNode } from "react";

const operations = new Map([
  ["raise", "failure"],
  ["emit", "output"],
  ["rawemit", "output"],
  ["rawoutput", "output"],
  ["rawinput", "read"],
  ["require", "read"],
  ["stream", "read"],
  ["hook", "read"],
  ["pure", "flow"],
  ["streamEnd", "flow"],
  ["endStream", "flow"],
]);

export const HandlerCode = memo(function HandlerCode({
  source,
}: {
  source: string;
}) {
  // Consume comments, literals and whole identifiers before matching method names.
  const tokens =
    /\{-|--+(?![!#$%&*+./<=>?@\\^|~:-])[^\r\n]*|"(?:\\[\s\S]|[^"\\])*(?:"|$)|'(?:\\(?:[A-Za-z0-9]+|.)|[^'\\\r\n])'|\[[\w.]+\|[^\]]*?\|\]|[\p{L}_][\p{L}\p{M}\p{N}_']*/gu;
  const comments = /\{-|-\}/g;
  const parts: ReactNode[] = [];
  let plain = 0;
  let match;
  while ((match = tokens.exec(source))) {
    if (match[0] === "{-") {
      let depth = 1;
      comments.lastIndex = tokens.lastIndex;
      let delimiter;
      while (depth && (delimiter = comments.exec(source))) {
        depth += delimiter[0] === "{-" ? 1 : -1;
      }
      tokens.lastIndex = depth ? source.length : comments.lastIndex;
      continue;
    }
    const tone = operations.get(match[0]);
    if (!tone) continue;
    parts.push(
      source.slice(plain, match.index),
      <span className={"hs-" + tone} key={match.index}>
        {match[0]}
      </span>,
    );
    plain = tokens.lastIndex;
  }
  return (
    <>
      {parts}
      {source.slice(plain)}
    </>
  );
});
