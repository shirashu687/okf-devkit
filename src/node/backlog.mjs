import fs from "node:fs";
import path from "node:path";
import { TextDecoder, isDeepStrictEqual } from "node:util";
import { isMap, isScalar, parseDocument } from "yaml";
import { OkfError, dateOnly, parseYaml, rel, scalar, today, write } from "./core.mjs";
import { cmdIndex } from "./index.mjs";

const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const lineStart = (source, pos) =>
  pos ? Math.max(source.lastIndexOf("\n", pos - 1), source.lastIndexOf("\r", pos - 1)) + 1 : 0;

function commaIn(gap) {
  const match = gap.match(/^(?:\s|#[^\r\n]*)*,/);
  return match ? match[0].length - 1 : -1;
}

// Normalize lone CR only in the parser input so source offsets still match.
const yamlText = (source) => source.replace(/\r(?!\n)/g, "\n");

function patchField(source, field, replacement, newline) {
  const { contents, errors } = parseDocument(yamlText(source), { schema: "failsafe", keepSourceTokens: true });
  if (errors.length) throw new OkfError(`frontmatter を解釈できません: ${errors[0].message}`);
  if (!isMap(contents)) throw new OkfError("frontmatter がマップではありません");
  const { items, flow, range } = contents;
  const index = items.findIndex(({ key }) => isScalar(key) && key.value === field);
  if (index < 0) {
    if (replacement === null) return source;
    const entry = `${field}: ${replacement}`;
    if (flow) {
      const close = range[1] - 1;
      const last = items.at(-1);
      const trailing = last ? source.slice(last.value?.range[1] ?? last.key.range[1], close) : "";
      const comma = items.length && commaIn(trailing) < 0 ? "," : "";
      return source.slice(0, close) + comma + (items.length ? " " : "") + entry + source.slice(close);
    }
    const indent = items.length ? source.slice(lineStart(source, items[0].key.range[0])).match(/^ */)[0] : "";
    return source + indent + entry + newline;
  }

  const { key, value, srcToken } = items[index];
  const valueProperty = srcToken.sep?.find((token) => token.type === "tag" || token.type === "anchor");
  const colon = srcToken.sep?.find((token) => token.type === "map-value-ind");
  const keyStart = key.range[0];
  let valueStart = valueProperty?.offset ?? value?.range[0] ?? key.range[1];
  let valueEnd = value?.range[1] ?? valueStart;
  if (valueStart === valueEnd && colon) valueStart = valueEnd = colon.offset + 1;
  if (replacement !== null) {
    if (valueStart === valueEnd && source[valueStart - 1] === ":") {
      replacement = " " + replacement + (source[valueEnd] === "#" ? " " : "");
    } else if (valueStart === valueEnd && source[valueEnd] === "#") {
      replacement += " ";
    } else {
      const keyLine = lineStart(source, keyStart), valueLine = lineStart(source, valueStart);
      if (!flow && keyLine !== valueLine) {
        const padding = (keyStart - keyLine) - (valueStart - valueLine) + 1;
        replacement = " ".repeat(Math.max(0, padding)) + replacement;
      }
      // Collection and block-scalar ranges can include the following line break.
      valueEnd = valueStart + source.slice(valueStart, valueEnd).replace(/[ \t\r\n]+$/, "").length;
    }
    return source.slice(0, valueStart) + replacement + source.slice(valueEnd);
  }

  if (flow) {
    const nextKey = items[index + 1]?.key.range[0] ?? range[1] - 1;
    let comma = commaIn(source.slice(valueEnd, nextKey));
    if (comma >= 0) {
      const offset = valueEnd + comma;
      source = source.slice(0, offset) + source.slice(offset + 1);
    } else if (index) {
      const previousEnd = items[index - 1].value?.range[1] ?? items[index - 1].key.range[1];
      comma = commaIn(source.slice(previousEnd, keyStart));
      if (comma < 0) throw new OkfError(`\`${field}\` の編集位置を特定できません`);
      const offset = previousEnd + comma;
      return source.slice(0, offset) + source.slice(offset + 1, keyStart) + source.slice(valueEnd);
    }
    return source.slice(0, keyStart) + source.slice(valueEnd);
  }

  const terminal = valueStart + source.slice(valueStart, valueEnd).replace(/[ \t\r\n]+$/, "").length;
  const boundary = /\r\n|\r|\n/.exec(source.slice(terminal));
  const end = boundary ? terminal + boundary.index + boundary[0].length : source.length;
  return source.slice(0, lineStart(source, keyStart)) + source.slice(end);
}

function frontmatter(text, strict) {
  const lines = text.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g);
  const opening = lines.next().value[0];
  const newline = opening.match(/(?:\r\n|\r|\n)$/)?.[0];
  const marker = opening.replace(/^\uFEFF/, "").replace(/[\r\n]+$/, "");
  if ((strict ? marker : marker.trim()) === "---") {
    const indent = marker.match(/^\s*/)[0];
    for (const line of lines) {
      const closer = line[0].replace(/[\r\n]+$/, "");
      // An indented marker within a YAML block scalar is data.
      if (strict ? closer === "---" : ["---", "...", indent + "---", indent + "..."].includes(closer.trimEnd()))
        return [opening.length, line.index, newline];
    }
  }
  throw new OkfError("frontmatter の開始または終端がありません");
}

function updatedItem(text, state, bundle, name) {
  const [start, end, newline] = frontmatter(text, bundle.okf03);
  let source = text.slice(start, end);

  function parse(content) {
    const mapping = parseYaml(yamlText(content), name, bundle.okf03);
    if (typeof mapping?.type !== "string" || mapping.type.trim() !== "Backlog Item")
      throw new OkfError("対象の type は Backlog Item である必要があります");
    return mapping;
  }

  let original;
  try {
    original = parse(source);
  } catch (error) {
    if (!(error instanceof OkfError)) throw error;
    // YAML 1.1 may reject an invalid unquoted date before we can repair it.
    original = parse(patchField(source, "done_at", "null", newline));
  }
  const expected = { ...original, state };
  if (original.state !== state) source = patchField(source, "state", scalar(state), newline);
  if (state === "done") {
    const wasDone = typeof original.state === "string" && original.state.trim() === "done";
    const validDate = dateOnly(original.done_at) && !original.done_at.startsWith("0000-");
    if (!wasDone || !validDate) {
      expected.done_at = today();
      source = patchField(source, "done_at", expected.done_at, newline);
    }
  } else if (Object.hasOwn(original, "done_at")) {
    source = patchField(source, "done_at", null, newline);
    delete expected.done_at;
  }
  if (!isDeepStrictEqual(parse(source), expected))
    throw new OkfError("他の frontmatter を保持したまま状態を更新できません");
  return text.slice(0, start) + source + text.slice(end);
}

export function cmdBacklogSet(bundle, args) {
  const { id, state } = args, prefix = `${bundle.backlog.prefix ?? "B"}-`;
  if (!(bundle.backlog.states ?? []).includes(state))
    throw new OkfError(`\`--state ${state}\` は状態語彙にありません`);
  if (!id.startsWith(prefix) || !/^[0-9]{4}$/.test(id.slice(prefix.length)))
    throw new OkfError(`Backlog ID が不正です: ${id}`);

  const directory = bundle.backlogDir();
  const entries = fs.existsSync(directory) && fs.statSync(directory).isDirectory()
    ? fs.readdirSync(directory, { withFileTypes: true }) : [];
  const candidates = entries.filter((entry) => {
    const { name } = entry;
    return name.endsWith(".md") && !bundle.isReserved(name) &&
      (name === `${id}.md` || name.startsWith(`${id}-`)) &&
      (entry.isFile() || entry.isSymbolicLink());
  });
  if (candidates.length !== 1) {
    const reason = candidates.length ? "重複しています" : "見つかりません";
    throw new OkfError(`Backlog ID が${reason}: ${id}`);
  }
  const [entry] = candidates;
  if (entry.isSymbolicLink())
    throw new OkfError(`シンボリックリンクは更新できません: ${entry.name}`);
  const target = path.join(directory, entry.name);
  const original = fs.readFileSync(target);
  const updated = Buffer.from(updatedItem(utf8.decode(original), state, bundle, entry.name));
  if (!updated.equals(original)) {
    if (!fs.readFileSync(target).equals(original))
      throw new OkfError(`編集中にファイルが変更されました: ${entry.name}`);
    const mode = process.platform !== "win32" ? fs.statSync(target).mode & 0o7777 : undefined;
    write(target, updated, { mode });
  }

  console.log(rel(target, bundle.repo));
  if (args.index) {
    try {
      if (!cmdIndex(bundle, { write: true, quiet: true })) return 0;
    } catch (error) {
      console.error(error.message);
    }
    console.error("Markdown の状態は保存済みです。索引の問題を解消してから okf index --write を実行してください。");
    return 1;
  }
  return 0;
}
