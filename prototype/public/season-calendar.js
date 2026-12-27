// V37 节日和时令 (2026-11-08, Beijing time; operator: 「按这个顺序依次都去做」, recommendation 7). A few days a year the
// room should know what day it is. Dates are Beijing dates ('MM-DD' every year, 'YYYY-MM-DD' for a dated one such as
// the winter solstice: 2026-12-21 20:50 UTC is 12-22 in Beijing). Each day gives the reply prompt how she may bring it
// up, one sentence for the opening line, and a dead-air question that day (public/dead-air.js). Never selling: no
// products, shops, platforms or prices, no asking anyone to spend. Lunar festivals (除夕, 春节, 元宵) move every year:
// add them with checked dates before they come.
const ONCE = '整场提两三次就够，别每条都扯这个。';
export const SEASON_DAYS = Object.freeze([
  Object.freeze({id: 'double-11', name: '双十一', dates: Object.freeze(['11-11']),
    hint: '聊到买东西、快递、熬夜抢购时可以顺口接一句：本鲸的购物车只放得下房租和电费；凑满减、付尾款、快递堆成山这些梗可以用。不推荐任何商品、店铺和平台，不报价格，不劝人花钱，也不提礼物。' + ONCE,
    opening: '今天双十一，本鲸的购物车只放得下房租。'}),
  Object.freeze({id: 'winter-solstice', name: '冬至', dates: Object.freeze(['2026-12-22', '2027-12-22']),
    hint: '一年里夜最长的一天。可以顺口问饺子还是汤圆、提一句天冷早点回家；别争南北谁对。' + ONCE,
    opening: '今天冬至，夜最长，吃饺子了没？'}),
  Object.freeze({id: 'christmas-eve', name: '平安夜', dates: Object.freeze(['12-24']),
    hint: '可以顺口说一句平安、苹果、窗外的小灯；一个人过的就多陪他聊两句。不劝人花钱，不提礼物。' + ONCE,
    opening: '今晚平安夜，深海也挂了一串小灯。'}),
  Object.freeze({id: 'christmas', name: '圣诞节', dates: Object.freeze(['12-25']),
    hint: '可以顺口说一句节日快乐；不劝人花钱，不提礼物，不讲宗教。' + ONCE,
    opening: '圣诞快乐，信箱今天也挂上了小灯。'}),
  Object.freeze({id: 'new-year-eve', name: '跨年夜', dates: Object.freeze(['12-31']),
    hint: '陪大家把这一年最后一晚过完，可以聊这一年最想记住的一件事；观众提起零点时可以一起倒数，别自己报时间。' + ONCE,
    opening: '今晚跨年，这一年最后一晚，我陪你们过完。'}),
  Object.freeze({id: 'new-year', name: '元旦', dates: Object.freeze(['01-01']),
    hint: '新年第一天。可以顺口说新年好、问问新的一年想干嘛；别说教，别逼人立目标。' + ONCE,
    opening: '新年第一天，新年好！'}),
]);

const BEIJING = 8 * 3600e3, pad = n => String(n).padStart(2, '0');
/** {year, md: 'MM-DD'} of the Beijing date. */
export function beijingDate(ms = Date.now()) { const d = new Date(ms + BEIJING); return {year: d.getUTCFullYear(), md: `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`}; }
/** Today's festival in Beijing, or null. */
export function seasonOf(ms = Date.now()) {
  if (!Number.isFinite(ms)) return null;
  const {year, md} = beijingDate(ms);
  return SEASON_DAYS.find(day => day.dates.some(date => date === md || date === `${year}-${md}`)) ?? null;
}
