// V28 「砰」 (the most-watched meme in the 2026-11-05 source review): a viewer "shoots" her
// and she plays dead — clutches her chest, X_X face down on the desk, springs back up.
// A shot is never a letter to answer. She plays it at most once a minute and never over
// a reply or a show; shots in between are counted and joked about the next time.
// A lone 啪 counts; a run of 啪 does not (啪啪啪 is crude slang).
export const BANG = /^\s*(?:(?:砰|嘭|biu|piu|pew|bang|🔫️?|💥)(?:\s*(?:砰|嘭|biu|piu|pew|bang|🔫️?|💥))*|啪)\s*[!！~～。.]*\s*$/iu;

const SOLO = Object.freeze(['……没死，诈尸了。', '呃——……开玩笑的，本鲸命硬。', '中弹了……算了，还有信没回，复活。', '砰？……行吧，躺一秒。好了，起来干活。']);
const NAMED = Object.freeze(['{name}砰我？……没死，诈尸了。', '{name}，就这枪法？本鲸还活着。']);
const MANY = Object.freeze(['被砰了{n}次，本鲸命硬。', '{n}发都没打死我，下次带点真本事。']);

export function createBangBit({ now = () => Date.now(), cooldownMs = 60000, freshMs = 30000 } = {}) {
  let shots = [], lastShow = -Infinity, serial = 0;
  return {
    /** A viewer's shot: counted until the next time she plays dead. */
    hit(name) {
      shots.push({ name: String(name ?? '').slice(0, 8), at: now() });
      if (shots.length > 99) shots.shift();
      return shots.length;
    },
    /** The bit to perform now, or null. It needs a recent shot, an idle stage and the cooldown. */
    due({ idle = false } = {}) {
      const t = now(), last = shots.at(-1);
      if (!idle || !last || t - last.at > freshMs || t - lastShow < cooldownMs) return null;
      const count = shots.length, names = [...new Set(shots.map(s => s.name).filter(Boolean))];
      shots = []; lastShow = t;
      const pool = count > 1 ? MANY : names.length ? NAMED : SOLO, line = pool[serial++ % pool.length];
      return { text: line.replaceAll('{n}', String(count)).replaceAll('{name}', names[0] ?? ''), actionId: 'play_dead', expressionId: 'E05', count };
    },
    pending: () => shots.length,
  };
}
