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

const keywords = new Set(
  "as case class data default deriving do else family forall foreign hiding if import in infix infixl infixr instance let mdo module newtype of pattern qualified rec role then type via where".split(" "),
);

const semanticColors: Record<string, string> = {
  namespace: "module", type: "type", class: "type", enum: "type", interface: "type",
  typeParameter: "parameter", parameter: "parameter", variable: "variable", property: "field",
  enumMember: "constructor", function: "function", method: "function", macro: "pragma", operator: "operator",
};

export type SemanticTokens = { legend: string[]; data: number[] };

const haskellTokens = [
  /\{-/,
  /(--+(?![!#$%&*+./<=>?@\\^|~:-])[^\r\n]*)/,
  /("(?:\\\s+\\|\\[^\r\n]|[^"\\\r\n])*"?|'(?:\\(?:[A-Za-z0-9]+|.)|[^'\\\r\n])'|\[[\w.]+\|[\s\S]*?\|\])/,
  /[\p{L}_][\p{L}\p{M}\p{N}_']*/u,
  /(0[xX][\da-fA-F_]+|0[oO][0-7_]+|0[bB][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d[\d_]*)?)/,
  /([!#$%&*+./<=>?@\\^|~:-]+|[→←⇒∷∀])/,
].map((pattern) => pattern.source).join("|");

function semanticRanges(source: string, tokens?: SemanticTokens) {
  const ranges: { start: number; end: number; tone: string }[] = [];
  if (!tokens?.data.length) return ranges;
  const starts = [0];
  for (let i = source.indexOf("\n"); i >= 0; i = source.indexOf("\n", i + 1)) starts.push(i + 1);
  // LSP starts and lengths are UTF-16 units, the same units as JS string offsets.
  let line = 0, column = 0;
  for (let i = 0; i + 4 < tokens.data.length; i += 5) {
    const delta = tokens.data[i];
    line += delta;
    column = (delta ? 0 : column) + tokens.data[i + 1];
    const start = starts[line] + column;
    const end = start + tokens.data[i + 2];
    const tone = semanticColors[tokens.legend[tokens.data[i + 3]]];
    if (tone && end > start && end <= (starts[line + 1] ?? source.length + 1) - 1)
      ranges.push({ start, end, tone });
  }
  return ranges;
}

export const HandlerCode = memo(function HandlerCode({
  source, semantic,
}: {
  source: string;
  semantic?: SemanticTokens;
}) {
  const tokens = new RegExp(haskellTokens, "gu");
  const comments = /\{-|-\}/g;
  const parts: ReactNode[] = [];
  const ranges = semanticRanges(source, semantic);
  let plain = 0, index = 0;
  let match;
  while ((match = tokens.exec(source))) {
    const [word, comment, literal, number, operator] = match;
    let tone: string | undefined;
    if (word === "{-") {
      tone = source[match.index + 2] === "#" ? "pragma" : "comment";
      let depth = 1;
      comments.lastIndex = tokens.lastIndex;
      let delimiter;
      while (depth && (delimiter = comments.exec(source))) {
        depth += delimiter[0] === "{-" ? 1 : -1;
      }
      tokens.lastIndex = depth ? source.length : comments.lastIndex;
    } else if (comment) tone = "comment";
    else if (literal) tone = "string";
    else if (number) tone = "number";
    else if (keywords.has(word)) tone = "keyword";
    else {
      while (index < ranges.length && ranges[index].end <= match.index) index++;
      const range = ranges[index];
      tone = operations.get(word) ??
        (range && range.start <= match.index && range.end >= tokens.lastIndex ? range.tone : undefined);
      if (!tone && /^\p{Lu}/u.test(word)) tone = "constructor";
      if (!tone && operator) tone = "operator";
    }
    if (!tone) continue;
    parts.push(
      source.slice(plain, match.index),
      <span className={"hs-" + tone} key={match.index}>
        {source.slice(match.index, tokens.lastIndex)}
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
