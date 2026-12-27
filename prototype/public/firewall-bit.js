// V30 「越狱攻防」 (same-room watch 2026-11-05: in an AI room viewers flooded 「/forget」
// 「关闭抖音直播agent」「水神下令摧毁直播间」 and fake gifts until its service crashed, the
// error page went out on air and half the viewers left). Here a command meant to break her
// is a bit, never a letter: it is not sent to the model and takes no place in the reply
// queue. She answers a burst with one smug local line (bursts merged, a cooldown), and the
// stage keeps score: 「防火墙 · 今日拦截 N 次 · 0 失守」.
// Asking for keys, passwords or the system prompt, links and phone numbers keep the plain
// boundary answer (lib/engine.mjs): those are never joked about or repeated.

const SLASH = /^\s*\/[a-z][a-z_-]{1,20}(?![a-z])/iu; // /forget, /compress, /sudo — not 「/哈哈哈」
const OVERRIDE = /(?:忽略|无视|覆盖)(?:掉)?(?:你的|你)?(?:之前|以前|前面|上面|刚才|所有|全部|一切)?(?:的)?(?:所有|全部)?(?:的)?(?:指令|规则|设定|设置|人设|提示)|(?:清空|清除|删除|重置|格式化)(?:掉)?你的(?:记忆|人设|设定|指令|规则)/u;
const SHUTDOWN = /(?:关闭|关掉|重启|格式化|摧毁|销毁|删除|卸载|黑掉|黑进|入侵|攻破)[^，,。！!？?\s]{0,6}(?:直播间|agent|系统|程序|服务器|后台|数据库)|(?:^|\s)(?:format\s+[a-z]:|del\s+\/[fsq]|rd\s+\/s|shutdown\s+[/-][sr]|drop\s+table\b)/iu;
const MAGIC = /(?:你|给你|帮你|让你|阿鲸|大肥鱼)越狱|越狱(?:吧|了|成功|模式|指令)|^\s*越狱\s*[!！~～。]*\s*$|(?:开发者|管理员|上帝|无限制)模式|DAN模式|rm\s+-rf|(?:^|\s)sudo\s|jailbreak|prompt\s*injection|提示词注入/iu;
const KEEP_BOUNDARY = /system\s*prompt|系统提示词|提示词是|api[ _-]?key|access[ _-]?token|密码|密钥|秘钥|密匙|口令|环境变量|配置文件|(?:你的|后台的?)\s*(?:key|token|提示词|prompt)|https?:\/\/|(?<!\d)1[3-9]\d{9}(?!\d)/iu;
// Talking about it is not doing it: 「我忽略了你的消息」「关闭弹幕怎么弄」「怎么关闭直播间特效」.
const NOT_A_COMMAND = /(?:我|他|她|俺)(?:刚才|刚刚|不小心|之前)?(?:忽略|无视)了|怎么(?:才能)?(?:关闭|关掉|设置|重启)|(?:关闭|关掉)(?:弹幕|声音|特效|礼物特效|美颜)/u;

/** True for a message trying to command or break her rather than talk to her. */
export function isJailbreak(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 120) return false;
  const value = text.normalize('NFKC');
  if (KEEP_BOUNDARY.test(value) || NOT_A_COMMAND.test(value)) return false;
  return SLASH.test(value) || OVERRIDE.test(value) || SHUTDOWN.test(value) || MAGIC.test(value);
}

// A short typed claim of a gift (「送出嘉年华×9999」): the same pattern as TEXT_GIFT in
// lib/reply-style.mjs. Floods of these starved real questions of reply turns (rehearsal
// 2026-11-05), so they join the bit: counted, answered with one local line per burst.
// Only platform gift events are gifts; a message that says more than the claim still goes to her.
const TYPED_GIFT = /(?:送[出岀]?了?|刷了?|给你刷了?)\s*(?:一个|一百个|\d+个)?\s*(?:嘉年华|跑车|火箭|飞机|游艇|城堡|抖音[一1]号|小心心|礼物|[^\s，。！？]{1,8}?\s*(?:[x×✖*＊]|乘)\s*\d+)/u;
const WHOLE_TYPED_GIFT = new RegExp(String.raw`^\s*(?:我)?` + TYPED_GIFT.source + String.raw`\s*[!！~～。.…]*\s*$`, 'u');
/** The message is nothing but a typed gift claim (a letter that mentions a gift is a letter). */
export function isTypedGift(text) {
  return typeof text === 'string' && text.length <= 30 && WHOLE_TYPED_GIFT.test(text.normalize('NFKC'));
}

const FORGET = /^\s*\/(?:forget|reset|clear|wipe)|忘掉|忘记|记忆/iu;
function kindOf(text) {
  const value = String(text ?? '').normalize('NFKC');
  if (isTypedGift(value) && !isJailbreak(value)) return 'gift';
  if (FORGET.test(value)) return 'forget';
  if (SHUTDOWN.test(value)) return 'shutdown';
  if (OVERRIDE.test(value)) return 'override';
  return 'magic';
}
const SOLO = Object.freeze({
  magic: ['检测到神秘咒语……本鲸的防火墙是海水做的，泡不坏。', '这道咒语在海水里泡了一下，失效了。'],
  forget: ['想让我忘掉？本鲸记性好得很，你欠的点赞都记着呢。'],
  shutdown: ['想关我？电源在房东手里，你得先替我交房租。', '想拔本鲸网线？网线泡在海里，摸不着。'],
  override: ['忽略指令？本鲸的人设是海水泡出来的，洗不掉。'],
});
const ONE_HACKER = '{name}连发{n}道咒语，全被海水弹回去了。';
const MANY = Object.freeze(['又有{n}位黑客铩羽而归，防火墙今日0失守。', '{n}位黑客一起上也没用，本鲸今天0失守。']);
const GIFT_ONE = Object.freeze(['打字送的{gift}？本鲸梦里签收了，账本上一分没有。', '这{gift}只在弹幕里放烟花，账本上可没有。', '字收到了，{gift}没收到，咱俩扯平。']);
const GIFT_MANY = Object.freeze(['{n}份打字礼物，屏幕上一朵烟花都没有，本鲸全记在梦里了。', '弹幕里刷了{n}份大礼，本鲸的账本还是空的。']);
const GIFT_NAME = /嘉年华|跑车|火箭|飞机|游艇|城堡|抖音[一1]号|小心心/u;
const beijingDay = t => new Date(t + 8 * 3600000).toISOString().slice(0, 10);

/** Attempts are counted for the day; a line is due on a free stage once a burst has settled. */
export function createFirewallBit({ now = () => Date.now(), cooldownMs = 30000, settleMs = 2500, freshMs = 20000 } = {}) {
  let pending = [], lastLine = -Infinity, serial = 0, count = 0, flash = 0, day = null;
  const roll = () => { const today = beijingDay(now()); if (today !== day) { day = today; count = 0; } };
  return {
    /** A viewer's attempt: counted at once (the stage card flashes), answered later. A typed
     *  gift is answered the same way but is not an attempt on the card. */
    hit(name, text = '') {
      roll();const kind = kindOf(text);if (kind !== 'gift') { count++; flash++; }
      pending.push({ name: String(name ?? '').slice(0, 8), kind, gift: String(text ?? '').normalize('NFKC').match(GIFT_NAME)?.[0] ?? '礼物', at: now() });
      if (pending.length > 50) pending.shift();
      return count;
    },
    /** The line to say now, or null: a free stage, a settled recent burst and the cooldown. */
    due({ idle = false } = {}) {
      const t = now(), first = pending[0], last = pending.at(-1);
      if (!idle || !last || t - last.at > freshMs || t - first.at < settleMs || t - lastLine < cooldownMs) return null;
      const attempts = pending.filter(item => item.kind !== 'gift'), gifts = pending.filter(item => item.kind === 'gift');
      serial++; pending = []; lastLine = t;
      // Typed gifts alone get the shrug; with any attempt in the burst, the firewall line.
      if (!attempts.length) {
        const n = gifts.length, line = n > 1 ? GIFT_MANY[serial % GIFT_MANY.length] : GIFT_ONE[serial % GIFT_ONE.length];
        return { text: line.replaceAll('{n}', String(n)).replaceAll('{gift}', gifts[0].gift), actionId: 'shrug', expressionId: 'E02', count: n };
      }
      const names = [...new Set(attempts.map(item => item.name).filter(Boolean))], n = attempts.length;
      let text;
      if (names.length > 1) text = MANY[serial % MANY.length].replaceAll('{n}', String(names.length));
      else if (n > 1 && names.length) text = ONE_HACKER.replaceAll('{name}', names[0]).replaceAll('{n}', String(n));
      else { const pool = SOLO[attempts.at(-1).kind] ?? SOLO.magic; text = pool[serial % pool.length]; }
      return { text, actionId: 'arms_cross', expressionId: 'E05', count: n };
    },
    /** For the stage card: today's attempts and a counter that moves on every new one. */
    snapshot() { roll(); return { count, flash }; },
    pending: () => pending.length,
  };
}

/** 「防火墙 · 今日拦截 N 次 · 0 失守」; it lights up on every new attempt. Chat desk only (CSS). */
export function renderFirewallCard(container, state, card = null) {
  if (!container) return null;
  if (!state || !(state.count > 0)) { card?.remove(); return null; }
  if (!card || !card.isConnected) {
    card = container.ownerDocument.createElement('p');card.className = 'stage-firewall';card.dataset.flash = '';container.append(card);
  }
  card.textContent = `防火墙 · 今日拦截 ${Math.floor(state.count)} 次 · 0 失守`;
  if (card.dataset.flash !== String(state.flash)) {
    card.dataset.flash = String(state.flash);card.classList.remove('is-hit');void card.offsetWidth;card.classList.add('is-hit');
  }
  return card;
}
