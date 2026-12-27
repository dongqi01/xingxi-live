// V31 剧情台词 (operator's request 2026-11-07「剧情数据训练」): every spoken story beat had one fixed line,
// so the same 「新的一月，本鲸重新开张！」 came back every month and every stream. Each beat now has three
// lines with their asides, in her voice (嘴硬, a little sly, soft underneath and never admitting it),
// taken in turn and remembered across streams. As before, no line asks anyone for money or gifts.
export const STORY_LINES=Object.freeze({
  'landlord-knock':[
    ['月底收租啦。橘姐敲门了，让本鲸先数数回信攒的钱。','完了，房租还差一大截。'],
    ['咚咚咚……信箱的房租到期了。尾巴藏好，假装没听见。','橘姐肯定看见尾巴了。'],
    ['房东橘姐来收信箱的租金了。你们看一眼门，我数一眼钱。','这个月的信得回快一点了。'],
  ],
  'power-cut':[
    ['啪……停电了。行吧，摸黑也得接着回信。','牛马的命，停电了也得干活……'],
    ['灯灭了。没事，你们的弹幕够亮，本鲸就着弹幕回信。','电费单明明放桌上了……'],
    ['停电了？好家伙，深海本来就黑，这下更深海了。','摸黑写的字，丑了别怪我。'],
  ],
  'rent-paid':[
    ['信箱的房租到期啦。回信攒的钱刚交给橘姐，这个月能安心开门了。','钱包又瘦了一圈。'],
    ['账本翻到交租日。用本鲸钱包里的钱交完房租，信箱照常营业。','钱包：叹气。'],
    ['橘姐来收信箱的房租。我把攒的工钱付清了，接着拆你们的信。','下个月的房租……下个月再说。'],
  ],
  'power-restored':[
    ['来电了！谢谢大家，本鲸又看得清信纸了。','差点就要在黑里过夜了。'],
    ['灯亮了！刚才陪本鲸摸黑的，我都记着呢。','才不是感动，是灯太亮了。'],
    ['来电了来电了。信纸、算盘、尾巴，一样没少。','幸好没把信写到桌子上。'],
  ],
  broke:[
    ['余额见底了。……没事，本鲸还能接活。','今晚泡面也得省着吃。'],
    ['钱包空了。没关系，信箱还开着，本鲸靠手艺吃饭。','泡面加个蛋都要犹豫了。'],
    ['余额归零。行，从零开始，本鲸最会白手起家。','嘴上这么说，心里在滴血。'],
  ],
  'new-month':[
    ['新的一月，本鲸重新开张！','这个月一定要把房租攒出来。'],
    ['翻日历了，新的一月。信箱照常营业，你们照常来。','希望这个月房东少来两趟。'],
    ['又是新的一月。上个月的烦心事，本鲸折成纸飞机扔了。','扔之前还偷偷看了一眼。'],
  ],
  grace:[
    ['房东说再宽限几天……呼，灯也开了，接着干活。','这个月得多回几封信了。'],
    ['房东心软了，宽限几天。本鲸鞠个躬，回去加班。','房东其实人还不错……别告诉他是我说的。'],
    ['宽限成功，灯也亮了。今晚多回几封信补回来。','欠的总要还，本鲸有骨气。'],
  ],
  'electricity-paid':[
    ['电费单来了……交了交了，灯可不能灭。','心疼，但不说。'],
    ['电费单又来了。交！灯不能灭，你们的信还等着回呢。','这个月得省着点开灯了。'],
    ['电费交上了。算盘说这个月还撑得住。','算盘也可能在骗我。'],
  ],
});

/**
 * The next line for a story beat: {line, aside} taken in turn per beat, the turn kept in `storage`
 * ({load(), save(value)}) so the next stream starts where this one stopped. A beat without
 * lines here keeps its own (or none).
 */
export function createStoryLines({storage=null,lines=STORY_LINES}={}){
  let turns={};
  try{const saved=storage?.load?.();if(saved&&typeof saved==='object')for(const [type,value] of Object.entries(saved))if(Number.isSafeInteger(value)&&value>=0)turns[type]=value;}catch{}
  return {
    next(type,fallback={}){
      const list=lines[type];
      if(!Array.isArray(list)||!list.length)return {line:fallback.line,aside:fallback.aside};
      const turn=turns[type]??0,[line,aside]=list[turn%list.length];
      turns={...turns,[type]:(turn+1)%list.length};try{storage?.save?.(turns);}catch{}
      return {line,aside};
    },
  };
}
