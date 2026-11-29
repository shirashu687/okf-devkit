export const hasSupportedNode = Number(process.versions.node.split(".")[0]) >= 24;

export function reportUnsupportedNode() {
  console.error(
    `エラー: okf-devkit には Node.js 24 以上が必要です（検出: ${process.version}）。` +
      " Node.js を更新するか、Node.js 22 対応の okf-devkit v0.1.0 を使用してください。",
  );
  return 1;
}
