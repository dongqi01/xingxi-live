// A nickname she can say aloud (V28). Douyin's default names ("用户8237461",
// "user_8237461", plain digits) are not read out digit by digit; emoji and
// symbols are dropped; a rude, sensitive or advertising nickname is never
// repeated; a long name is shortened where it still sounds like a name.
// Greetings, gift thanks, the birthday wall, dedications, song lines and the
// chat prompt all say names through here, so a viewer is called the same way.
export const FALLBACK_NAME='这位海友',NEWCOMER_NAME='新来的海友';

// The bridge labels a missing nickname 匿名观众; guest-masked handles ("张***", "m***") and platform defaults are folded to 海友.
const DEFAULT_NAME=/^(?:用户|抖音用户|手机用户|新用户|游客|访客|匿名观众|匿名用户|匿名)(?:[0-9a-z]*|\d{5,}.*)$|^user[0-9a-z]*\d[0-9a-z]*$|^(?:dy|tt)?\d+$/iu;
const MASKED_HANDLE=/^.{0,2}[*＊]{2,}$/u;
// Matched without spaces or symbols, so "傻 逼" and "s.b" are caught too; a Latin
// "sb" only on its own ("SB王", not "Sbastian"), "qq" only as a contact (not QQ糖).
// One list for names and for her own speech (lib/reply-style.mjs), so a word banned in one is banned in both.
export const POLITICAL_WORDS='汪精卫|习近平|习大大|习主席|毛泽东|毛主席|邓小平|江泽民|胡锦涛|温家宝|李克强|李鹏|周恩来|刘少奇|朱镕基|华国锋|胡耀邦|赵紫阳|林彪|江青|张春桥|姚文元|王洪文|四人帮|薄熙来|周永康|蒋介石|蔡英文|赖清德|马英九|达赖|特朗普|拜登|普京|泽连斯基|金正恩|希特勒|纳粹|共产党|国民党|民进党|总书记|党中央|文化大革命|文革|台独|藏独|疆独|港独|法轮|六四|天安门事件';
const UNSAFE=new RegExp(/傻逼|煞笔|沙比|傻比|傻b|艾斯比|艾斯贼|爱死比|(?:^|[^a-z])sb(?:$|[^a-z])|草泥马|操你|艹你|你妈|尼玛|妈的|他妈|野爹|tmd|cnm|nmsl|狗日|日你|去死|死全家|废物|垃圾|智障|脑残|畜崽|凡畜|畜生|狗崽|杂种|孽种|婊|贱人|屌|屄|鸡巴|fuck|shit|bitch|色情|约炮|裸聊|做爱|春药|发骚|骚货|乱伦|捉奸|出轨|当小三|偷穿女装|赌|博彩|代理|兼职|刷单|加微|加v|vx|微信|qq\d|qq号|qq群|加q/.source+'|'+POLITICAL_WORDS,'iu');
// Streamer-bait nicknames ("看到我的都是艾斯贼", "念我名字是猪", "我是你爹", "叫我爸爸") and risqué/taboo handles ("偷穿女装…小三", "爱露不会露") must never be spoken aloud on air.
const BAIT_NICKNAME=/(?:看到|看见|刷到|念到?|读到?|叫到?)(?:我|这(?:个)?(?:名字|昵称|id)?)的?(?:人|观众|主播)?都是|(?:念|读|喊|叫)我(?:的)?(?:名字|昵称|id)?(?:是|就是|变|当)|^(?:我是|咱是|劳资是|老子是)?你(?:的)?(?:亲)?(?:爹|爸+|爷+|祖宗|妈+|奶奶|主人)|(?:叫|喊)(?:我|一声|声)(?:爹|爸+|爷+|祖宗|主人)|偷穿.{0,4}女装|姐夫.{0,6}逼我|小三|绿帽|黑丝|白丝|丝袜|露胸|走光|擦边|爱露.{0,3}露/iu;
// Keyboard-smash single-word Latin handles ("ehnffbnhddfjkyfhkkye", "asdfghjkl") have 5+ consonants in a row or near-zero vowels; call them 这位海友 instead of spelling gibberish.
const isLatinGibberish=(words)=>{
  if(words.length!==1)return false;
  const w=words[0].replace(/\d+/gu,'');
  if(w.length<8)return false;
  if(/[bcdfghjklmnpqrstvwxz]{5,}/iu.test(w))return true;
  const vowels=(w.match(/[aeiouy]/giu)||[]).length;
  return w.length>=10&&vowels/w.length<0.18;
};
// A single bare interjection/particle/pronoun ("嗯😆😆" -> "嗯", "啊~~" -> "啊") sounds like a stammer ("早啊嗯"), unlike real 1-char names ("熙", "凉").
const BARE_PARTICLE_NAME=/^[嗯啊哦噢喔呃额唉哎诶欸哼啧喂哈呵嘿哟呐呀啦吧吗呢了着过的地得我你他她它]$/u;
// A shortened name should not end on a little word: "一个很长的" → "一个很长".
const TRAILING=/[的之了与和及在是很个]+$/u;
const LETTERS=/[^\p{L}\p{N}]/gu;

/** True when a nickname, or any text, carries a word she must not say aloud. */
export const isUnsafeName=value=>UNSAFE.test(String(value??'').normalize('NFKC').replace(LETTERS,''));

/**
 * {say,kind}: say is the name to read aloud ('' when there is none); kind is
 * 'name', 'default' (a platform default or digits), 'symbols' (only emoji or
 * punctuation), 'unsafe' or 'empty'.
 */
const ENCLOSED_BADGES=/[\u2460-\u24ff\u{1f100}-\u{1f1ff}]/gu;
const KAOMOJI_PARENS=/[（(]\s*[oO0xX><^;TQvV•｡.·_~ˇ´`'-]{1,9}\s*[)）]/gu;
// Unparenthesized kaomoji handles ("o.0?", "O.o", "T_T", "QAQ", "QwQ") should be greeted as 海友 rather than read out as "o 0".
const BARE_KAOMOJI=/^(?:[oO0][._\-~^][oO0]|[tTqQ][._\-~^][tTqQ]|[xX][._\-][xX]|qaq|tat|qwq|ovo)[?？!！~～.\s]*$/iu;
const PAREN_DIGITS=/[（(]\s*\d{1,6}\s*[)）]/gu;
// Parenthesized relationship/account status tags ("讨厌跑操(已有闺)", "林深(退网)", "阿澈(慢回)") are profile badges, not spoken names.
const PAREN_BIO_TAG=/[（(【\[]\s*(?:已有(?:闺蜜?|对象|男友|女友|老婆|老公|固玩|cp|搭子)|有(?:闺蜜?|对象|cp)|已婚|单身|退网(?:中)?|半退(?:网)?|淡网|慢回|勿扰|不私(?:信)?|禁私|小号|大号|备用号?|备考(?:中)?|上学(?:中)?|住校|停更|封心)\s*[)）】\]]/giu;
const GAME_PREFIX=/^(?:和平精英|王者荣耀|暗区突围|三角洲行动|火影忍者|英雄联盟|无畏契约|永劫无间|穿越火线|第五人格|蛋仔派对|元梦之星|金铲铲之战|崩坏星穹铁道|绝区零|鸣潮)/u;
// Douyin built-in bracketed emoji shortcodes (e.g. "沐尘[烟花]", "清风[玫瑰]", "[呲牙]") must not be read out as part of a viewer's name.
export const DOUYIN_BRACKET_EMOTE=/\[(?:烟花|礼花|爆竹|鞭炮|庆祝|撒花|气球|礼物|红包|发财|元宝|锦鲤|福|喜|灯笼|蛋糕|生日蛋糕|干杯|啤酒|咖啡|奶茶|西瓜|吃瓜|吃瓜群众|玫瑰|鲜花|花|枯萎|爱心|小心心|心|红心|比心|送心|心碎|伤心|嘴唇|亲亲|飞吻|左亲亲|右亲亲|拥抱|抱抱|握手|合十|祈祷|鲸鱼点赞|赞|超赞|点赞|强|弱|拳头|胜利|耶|勾引|好的|ok|no|666|18禁|给力|威武|加油|鼓掌|拍手|太阳|月亮|星星|彩虹|闪电|火焰|火|炸弹|便便|屎|骷髅|猪头|狗头|doge|二哈|柴犬|猫头|猫咪|兔子|熊猫|微笑|撇嘴|色|色眯眯|花痴|呆|发呆|呆住|得意|流泪|泪奔|害羞|闭嘴|睡|睡着|大哭|尴尬|发怒|怒|调皮|呲牙|惊讶|震惊|惊呆|目瞪口呆|难过|酷|装酷|墨镜|冷汗|抓狂|吐|吐血|吐彩虹|偷笑|愉快|可爱|卖萌|白眼|翻白眼|斜眼|傲慢|饥饿|困|惊恐|流汗|汗|黑线|憨笑|悠闲|奋斗|咒骂|疑问|疑惑|问号|嘘|嘘声|晕|晕倒|疯了|衰|敲打|再见|拜拜|挥手|擦汗|抠鼻|坏笑|奸笑|嘿哈|机智|左哼哼|右哼哼|哈欠|鄙视|委屈|委屈巴巴|快哭了|阴险|吓|可怜|可怜巴巴|眨眼|笑哭|破涕为笑|泣不成声|捂脸|捂眼|没眼看|皱眉|摊手|摸头|思考|我想静静|静静|叹气|苦笑|裂开|无语|暗中观察|石化|酸了|柠檬|真香|打脸|灵魂出窍|流鼻血|舔屏|星星眼|崇拜|期待|笑而不语|狂笑|大笑|哈哈|嘻嘻|呵呵|抿嘴|嘟嘴|吐舌|鬼脸|扮鬼脸|戴口罩|生病|发烧)\]/giu;
// Classic Douyin/QQ wing-frame ornaments ("༺ཌ༈ℳ๓₯㎕稚梦🐾༈ད༻") & superscript clan tags ("ᴬᴱᶜ霜黳ᴬᴱᶜ"): NFKC expands ℳ -> "M", ㎕ -> "μl", ᴬᴱᶜ -> "AEc".
const COMPAT_UNIT_OR_MARK=/[\u02b0-\u02ff\u1d2c-\u1d6a\u1d9b-\u1dbf\u2070-\u209f\u2100-\u2109\u2116-\u2129\u3200-\u33ff]/gu;
const WING_FRAME_SCRIPT=/[\u0980-\u0dff\u0f00-\u0fff\u1b00-\u1b7f\ua980-\ua9df\u0e00-\u0e7f\u20a0-\u20cf]/u;
// Pure CJK stroke glyphs (丨 U+4E28, 丶 U+4E36, 丿 U+4E3F…) act as dividers/kaomoji on Douyin; TTS reads 丨 as "滚".
const CJK_STROKES=/[\u4e28\u4e36\u4e3f\u4e40\u4e41]+/gu;
// Standard BMP Han (\u4e00-\u9fff) excludes non-BMP CJK Extension B-I stunt glyphs (e.g. 𰻝 U+30EDD) that TTS skips/garbles.
const SPOKEN=/[^\u4e00-\u9fff\p{Script=Hiragana}\p{Script=Katakana}\uac00-\ud7a3a-zA-Z0-9]/gu;
const FOLLOWER_GOAL_SUFFIX=/\d*(?:冲刺?|目标|挑战|突破)\d*[kKwW万千百]?粉(?:丝)?$/u;
export function stripNicknameOrnaments(value){
  let s=String(value??'');
  // "沈紫芷𝓟𝓲𝓼𝓬𝓮": when a 2-4 char Chinese name is followed by decorative Mathematical Script Latin, say the Chinese name.
  if(/^[\s]*[\u4e00-\u9fff]{2,4}[\s\u{1d400}-\u{1d7ff}]+$/u.test(s))s=s.replace(/[\u{1d400}-\u{1d7ff}]+/gu,' ');
  // "10^205加洛特199冲刺1000粉": strip leading power notation when spoken chars remain.
  const withoutPow=s.replace(/^\s*\d{1,4}\s*\^\s*\d{1,4}\s*/u,' ');
  if([...withoutPow.normalize('NFKC').replace(SPOKEN,'')].length>=2)s=withoutPow;
  const dropLetterlike=WING_FRAME_SCRIPT.test(s)||/[\u4e00-\u9fff]/u.test(s);
  const base=(dropLetterlike?s.replace(/[\u2100-\u214f]/gu,' '):s)
    .replace(COMPAT_UNIT_OR_MARK,' ').replace(/[\u0980-\u0dff\u0f00-\u0fff\u1b00-\u1b7f\ua980-\ua9df\u20a0-\u20cf]+/gu,' ')
    .replace(DOUYIN_BRACKET_EMOTE,' ').replace(ENCLOSED_BADGES,'').replace(KAOMOJI_PARENS,'').replace(PAREN_DIGITS,' ').replace(CJK_STROKES,' ');
  const withoutBio=base.replace(PAREN_BIO_TAG,' ');
  return [...withoutBio.normalize('NFKC').replace(SPOKEN,'')].length>=2?withoutBio:base;
}
const SHORT_DIGIT_NAME=/^(?:[0-9]{2,5}|([0-9])\1{5,7})$/u;
export function nameInfo(value){
  const rawInput=String(value??'').replace(/[\u0000-\u001f\u007f]/g,'').trim();
  const fullRaw=rawInput.normalize('NFKC');
  if(!fullRaw)return {say:'',kind:'empty'};
  if(MASKED_HANDLE.test(fullRaw))return {say:'',kind:'default'};
  const safetyLetters=fullRaw.replace(LETTERS,'');
  if(!safetyLetters)return {say:'',kind:'symbols'};
  // 2026-11-24 白天场复盘：「77777」是首次送礼榜第一，她一整场叫他「这位海友」。两到五位的数字、或者六到八位同一个数字，
  // 是观众自己起的名字，一位一位念成中文（七七七七七、一二三）；更长的、杂的（996007、手机号）仍当平台默认号。
  if(SHORT_DIGIT_NAME.test(safetyLetters))return {say:[...safetyLetters].map(d=>'零一二三四五六七八九'[d]).join(''),kind:'name'};
  if(DEFAULT_NAME.test(safetyLetters))return {say:'',kind:'default'};
  const raw=stripNicknameOrnaments(rawInput).normalize('NFKC');
  const cleanSafety=raw.replace(LETTERS,'');
  if(UNSAFE.test(safetyLetters)||UNSAFE.test(safetyLetters.replace(CJK_STROKES,''))||UNSAFE.test(cleanSafety)||BAIT_NICKNAME.test(safetyLetters)||BAIT_NICKNAME.test(cleanSafety))return {say:'',kind:'unsafe'};
  if(BARE_KAOMOJI.test(rawInput))return {say:'',kind:'symbols'};
  const letters=raw.replace(SPOKEN,'');
  if(!letters)return {say:'',kind:'symbols'};
  // "小林8237461", "2023江南剑客": a long number is a prefix or suffix, not how people say the name.
  let say=letters.replace(/^\d{4,}|\d{4,}$/gu,'');if([...say].length<2)say=letters;
  // "和平精英JXY花葬", "王者荣耀阿杰": strip leading game channel tag when a real handle follows.
  const withoutGame=say.replace(GAME_PREFIX,'');if(withoutGame!==say&&[...withoutGame].length>=2&&[...withoutGame].length<=8)say=withoutGame;
  // "10^205加洛特199冲刺1000粉": strip Douyin follower-sprint suffix ("199冲刺1000粉") when a real handle precedes it.
  const withoutGoal=say.replace(FOLLOWER_GOAL_SUFFIX,'');if(withoutGoal!==say&&[...withoutGoal].length>=2)say=withoutGoal;
  if(BARE_PARTICLE_NAME.test(say))return {say:'',kind:'symbols'};
  // Latin names keep their spaces ("Lucky Star"); a long one is called by its first word.
  if(/^[a-z0-9]+$/iu.test(say)){
    const words=raw.replace(/[^a-z0-9\s]/giu,' ').replace(/\b\d{4,}\b/gu,' ').trim().split(/\s+/u).filter(Boolean);
    if(isLatinGibberish(words))return {say:'',kind:'symbols'};
    const spaced=words.join(' ');
    return {say:spaced&&spaced.length<=14?spaced:(words[0]&&words[0].length<=12?words[0]:say.slice(0,10)),kind:'name'};
  }
  const chars=[...say];
  if(chars.length>8){
    // A separated name ("海盐·不加糖的柠檬水", "@殷红、恋歌之夜风微凉") is called by its first part;
    // a channel suffix ("植物大战僵尸小剧场") drops the room tag before falling back to 4 chars.
    const first=raw.split(/[\s·•・、，,_\-|/\\]+/u).map(part=>part.replace(SPOKEN,'')).find(part=>[...part].length>=2);
    const stem=say.replace(/的?(?:小剧场|直播间|工作室|官方号?|频道|电台)$/u,'');
    const cut4=chars.slice(0,4).join(''),cleanCut=cut4.replace(/\d+$/u,'');
    say=first&&[...first].length<=8&&first!==say?first:stem!==say&&[...stem].length>=2&&[...stem].length<=8?stem:[...cleanCut].length>=2?cleanCut:cut4;
    const trimmed=say.replace(TRAILING,'');if([...trimmed].length>=2)say=trimmed;
  }else if(chars.length>=7&&/[\s·•・、，,|/\\]/u.test(raw)){
    // Class/group prefix ("汽修二班 水蓝色") uses the personal name; 7-8 char couplet ("༺࿈十里春风，百里长安࿈༻") uses its first clause.
    const parts=raw.split(/[\s·•・、，,|/\\]+/u).map(part=>part.replace(SPOKEN,'')).filter(Boolean);
    if(parts.length>=2&&/^.{1,4}(?:班|年级|群|组|区|服|分队|战队|学院|专业)$/u.test(parts[0])&&[...parts[1]].length>=2&&[...parts[1]].length<=6){
      say=parts[1];
    }else if(/[·•・、，,|/\\]/u.test(raw)){
      const first=parts.find(part=>[...part].length>=2&&[...part].length<=5);
      if(first&&first!==say){const trimmed=first.replace(TRAILING,'');say=[...trimmed].length>=2?trimmed:first;}
    }
  }
  return {say,kind:'name'};
}

/** The name to say, or the fallback when the nickname cannot be said. */
export function speakableName(value,{fallback=FALLBACK_NAME}={}){
  const info=nameInfo(value);return info.kind==='name'?info.say:fallback;
}
