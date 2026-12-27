export const controls = [
  "[data-library-file]", "[data-library-warning]", "[data-library-group-error]", "[data-library-set-group]", "[data-library-remove]",
  "[data-download-history-close]", "[data-download-history] [role=status]", "[data-download-history] time",
  ".library-day h2", ".library-day h3", ".library-entry-footer time", ".library-unavailable p",
  "[data-library-query]", "[data-library-game] option[value='']", "[data-history-game] option[value='']",
  "[data-library-category] option", "[data-library-group] option[value='']", "[data-library-group] option[value='未分组']",
  "[data-library-group-choice] option[value='']",
];

export const keys: Record<string, string> = {
  "library.downloadNote": "This list shows downloads sent to your browser. Files in a ZIP are listed separately. Check your browser’s downloads to see which files were saved.",
  "library.setGroup": "Set group",
  "library.historyNote": "Dates use Beijing time. Visits on the selected day are kept. Choose a game to delete only its visits. Saved items are unaffected.",
};

export const labels: Record<string, string> = {
  "选择收藏备份": "Choose a saved items backup", "取消收藏": "Remove", "关闭下载记录": "Close downloads",
  "暂无下载记录。": "No downloads yet.", "无法读取下载记录。": "Couldn’t load downloads.",
  "清空失败，请检查浏览器的存储设置。": "Couldn’t clear downloads. Check your browser’s storage settings.",
  "备份中没有收藏。": "This backup has no saved items.",
  "部分资源加载失败，请重试。": "Some items couldn’t load. Try again.",
  "当前浏览器不支持保存文件，请尝试使用系统打印功能保存此页。": "This browser can’t save files. Try saving this page from the print dialog.",
  "导出失败，请检查浏览器下载设置后重试。": "Couldn’t export. Check your browser’s download settings and try again.",
  "分组名称无效，请换一个。": "Choose a different group name.",
  "加载失败，请重试": "Couldn’t load. Try again.",
  "离线清单包含全部收藏的标题、分组和详情链接。收藏有变化时请重新保存。": "The offline list includes all saved titles, groups and links. Export it again after making changes.",
  "请填写有效名称，避开「未分组」和「全部分组」。": "Enter a valid name. “未分组” and “全部分组” are reserved.",
  "请先清空选择，再批量删除记录。": "Clear your selection before deleting visits.",
  "请先清空选择，再清空历史。": "Clear your selection before clearing history.",
  "请先取消选择，再移除此资源。": "Deselect this item before removing it.",
  "收藏已发生变化，请重新导入。": "Your saved items have changed. Import the backup again.",
  "所选资源已变化，请重新选择。": "Your selection has changed. Select the items again.",
  "文件过大，请选择本站导出的收藏备份。": "This file is too large. Choose a backup exported from Rhythm Archive.",
  "无法读取文件，请重新选择备份。": "Couldn’t read the file. Choose the backup again.",
  "无法解析文件，请选择本站导出的收藏备份。": "Couldn’t read this file. Choose a backup exported from Rhythm Archive.",
  "备份格式或版本不受支持，原有收藏已保留。": "Unsupported backup format or version. Your saved items are unchanged.",
  "备份中有无效记录，未导入任何收藏。": "This backup contains invalid entries. Nothing was imported.",
  "暂无可导出的收藏。": "No saved items to export.",
  "这项收藏已移除。": "This item is no longer saved.",
  "资源暂不可用，仍保留此记录。": "This item is unavailable. Its entry has been kept.",
};

export function format(value: string, label: (text: string) => string | undefined): string | undefined {
  const history = /^最近 (\d+) 项，最多保留 (\d+) 项。$/u.exec(value);
  if (history) return "Showing the last " + history[1] + (history[1] === "1" ? " item" : " items") + " (limit " + history[2] + ").";
  const imported = /^已导入 (\d+) 项收藏。(.*)$/u.exec(value);
  if (imported) {
    const skipped = imported[2] ? label(imported[2]) : "";
    if (skipped === undefined) return;
    return "Imported " + imported[1] + (imported[1] === "1" ? " item." : " items.") + (skipped ? " " + skipped : "");
  }
  const remove = /^(取消收藏|删除记录) (.+)$/u.exec(value);
  if (remove) return "Remove " + remove[2] + (remove[1] === "取消收藏" ? " from saved items" : " from history");
  const group = /^设置分组 (.+)$/u.exec(value);
  if (group) return "Set group for " + group[1]!.replace("，当前为", ", current group: ");
}
