// Publication dates, history groups and their clocks share one civil day.
const zone = "Asia/Shanghai";
export const archiveDate = new Intl.DateTimeFormat("zh-CN", {
  timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
});
export const archiveMonthDay = new Intl.DateTimeFormat("zh-CN", {
  timeZone: zone, month: "2-digit", day: "2-digit",
});
export const archiveTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
