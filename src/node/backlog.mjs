import fs from "node:fs";
import path from "node:path";
import { TextDecoder, isDeepStrictEqual } from "node:util";
import MarkdownIt from "markdown-it";
import { isMap, isScalar, parseDocument } from "yaml";
import { OkfError, dateOnly, parseYaml, rel, scalar, today, write } from "./core.mjs";
import { BacklogMetadata, backlogIdPattern, frontmatterBounds, labelVocabulary, metadataFile } from "./backlog-metadata.mjs";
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

function metadataOptions(args) {
  const updates = {};
  for (const [field, value, clear, empty, option] of [
    ["blocked_by", args.blockedBy, args.clearBlockedBy, [], "blocked-by"],
    ["parent", args.parent, args.clearParent, null, "parent"],
    ["labels", args.label, args.clearLabels, [], "label"],
  ]) {
    if (clear) {
      if (value !== undefined)
        throw new OkfError(`--${option} と --clear-${field.replaceAll("_", "-")} は同時に指定できません`);
      updates[field] = empty;
    } else if (value !== undefined) updates[field] = value;
  }
  return updates;
}

function migrationFields(bundle, original, body) {
  const updates = {};
  let note;
  if (!Object.hasOwn(original, "blocked_by")) {
    const lines = body.split(/\r\n|\r|\n/), candidates = [];
    for (const token of new MarkdownIt("commonmark").parse(body, {}))
      if (token.type === "paragraph_open" && token.level === 0 && token.map)
        for (const line of lines.slice(...token.map))
          if (line.startsWith("Blocked by:")) candidates.push([line, token.map[1] - token.map[0] === 1]);
    if (candidates.length) {
      const [candidate, standalone] = candidates[0];
      const ids = candidate.slice("Blocked by:".length).split(",").map((id) => id.trim());
      const pattern = new RegExp(`^${backlogIdPattern(bundle)}$`);
      if (candidates.length === 1 && standalone && ids.every((id) => pattern.test(id)))
        updates.blocked_by = ids;
      else note = "Blocked by: の記述が複数あるか、形式が曖昧なため取り込みません。";
    }
  }
  if (!Object.hasOwn(original, "labels")) {
    const vocabulary = labelVocabulary(bundle);
    if (vocabulary?.length && Array.isArray(original.tags)) {
      const labels = [...new Set(original.tags.filter((tag) => vocabulary.includes(tag)))];
      if (labels.length) updates.labels = labels;
    }
  }
  return { fields: updates, note };
}

function serializeField(value) {
  if (!Array.isArray(value)) return scalar(value);
  const elements = value.map((text) =>
    /^[A-Za-z][A-Za-z0-9_ -]*$/.test(text) ? scalar(text) : JSON.stringify(text));
  return "[" + elements.join(", ") + "]";
}

function updatedItem(text, state, fields, migrate, bundle, name) {
  const [start, end, newline] = frontmatterBounds(text, bundle.okf03);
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
    if (!(error instanceof OkfError) || state === undefined) throw error;
    // YAML 1.1 may reject an invalid unquoted date before we can repair it.
    original = parse(patchField(source, "done_at", "null", newline));
  }
  let note;
  if (migrate) {
    const bodyOffset = /\r\n|\r|\n/.exec(text.slice(end));
    const body = bodyOffset ? text.slice(end + bodyOffset.index + bodyOffset[0].length) : "";
    ({ fields, note } = migrationFields(bundle, original, body));
  }
  const expected = { ...original };
  if (state !== undefined) {
    if (original.state !== state) source = patchField(source, "state", scalar(state), newline);
    expected.state = state;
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
  }
  for (const [field, value] of Object.entries(fields)) {
    if (!Object.hasOwn(original, field) || !isDeepStrictEqual(original[field], value))
      source = patchField(source, field, serializeField(value), newline);
    expected[field] = value;
  }
  if (!isDeepStrictEqual(parse(source), expected))
    throw new OkfError("他の frontmatter を保持したまま Backlog Item を更新できません");
  return { text: text.slice(0, start) + source + text.slice(end), expected, fields, note };
}

export function cmdBacklog(bundle, args) {
  const { id, state } = args, migrate = args.kind === "migrate";
  const updates = migrate ? {} : metadataOptions(args);
  if (!migrate && state === undefined && !Object.keys(updates).length)
    throw new OkfError("backlog set には変更する項目を一つ以上指定してください");
  if (state !== undefined && !(bundle.backlog.states ?? []).includes(state))
    throw new OkfError(`\`--state ${state}\` は状態語彙にありません`);
  if (!new RegExp(`^${backlogIdPattern(bundle)}$`).test(id))
    throw new OkfError(`Backlog ID が不正です: ${id}`);

  const directory = bundle.backlogDir();
  const hasDirectory = fs.existsSync(directory) && fs.statSync(directory).isDirectory();
  const update = () => updateBacklogFile(bundle, args, directory, hasDirectory, updates, migrate);
  if (!hasDirectory || (migrate && !args.write)) return update();

  const lock = path.join(directory, ".okf-backlog.lock");
  try {
    fs.mkdirSync(lock);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    throw new OkfError(`Backlog が別の更新と競合しています（${path.basename(lock)}）`);
  }
  try {
    return update();
  } finally {
    fs.rmdirSync(lock);
  }
}

function updateBacklogFile(bundle, args, directory, hasDirectory, updates, migrate) {
  const { id, state } = args;
  const entries = hasDirectory ? fs.readdirSync(directory, { withFileTypes: true }) : [];
  const metadata = migrate || Object.keys(updates).length > 0;
  const candidates = entries.filter((entry) => {
    const { name } = entry;
    return name.endsWith(".md") && !bundle.isReserved(name) &&
      (name === `${id}.md` || name.startsWith(`${id}-`)) &&
      (metadata ? metadataFile(bundle, path.join(directory, name), entry)
        : entry.isFile() || entry.isSymbolicLink());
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
  const { text, expected, fields, note } = updatedItem(utf8.decode(original), state, updates, migrate, bundle, entry.name);
  const targetRel = rel(target, bundle.repo);
  const hasFields = Object.keys(fields).length > 0;
  if (migrate) {
    console.log(targetRel);
    console.log(hasFields ? "移行候補:" : "移行候補なし");
    for (const [field, value] of Object.entries(fields))
      console.log(`  ${field}: ${serializeField(value)}`);
    if (note) console.error(note);
  }
  if (hasFields) {
    if (Object.hasOwn(fields, "labels")) labelVocabulary(bundle);
    new BacklogMetadata(bundle, { file: target, fm: expected }).validateEdit(id, fields);
  }
  if (migrate && !args.write) return 0;

  const updated = Buffer.from(text);
  if (!updated.equals(original)) {
    if (!fs.readFileSync(target).equals(original))
      throw new OkfError(`編集中にファイルが変更されました: ${entry.name}`);
    const mode = process.platform !== "win32" ? fs.statSync(target).mode & 0o7777 : undefined;
    write(target, updated, { mode });
  }

  if (migrate) {
    if (!updated.equals(original)) console.log("移行しました。");
    return 0;
  }

  console.log(targetRel);
  if (args.index) {
    try {
      if (!cmdIndex(bundle, { write: true, quiet: true })) return 0;
    } catch (error) {
      console.error(error.message);
    }
    console.error("Markdown の状態は保存済みです。索引の問題を解消してから、対象の文書ルートで okf index --write を実行してください。");
    return 1;
  }
  return 0;
}
