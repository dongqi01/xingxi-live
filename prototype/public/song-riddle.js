// V32 猜歌谜 (live-room review 2026-11-08, operator: 「依次都去做优化」). 「猜歌」 starts a round: she gives a riddle
// about a song she has ready to sing, the first viewer to send its title wins and is named, and the winner can
// ask her to sing it. The riddles play on the title and the theme, never on lyrics (lyrics are someone's work,
// and quoting them on stream is a copyright question the operators have not settled). A hint after 25 s, the
// answer after 50 s. Only one round at a time, and a new one at least 90 s after the last.

export const RIDDLES=Object.freeze([
  ['稻香','一首回到童年田野的歌，风里全是米饭的味道。','周杰伦唱的。'],
  ['七里香','一种夏天开的白色小花，名字里带个数字。','周杰伦唱的。'],
  ['青花瓷','博物馆里那种蓝白相间的瓷器，直接拿来当歌名。','周杰伦唱的，很中国风。'],
  ['夜曲','晚上弹给人听的钢琴曲，两个字。','周杰伦唱的。'],
  ['简单爱','三个字，一种一点都不复杂的喜欢。','周杰伦唱的。'],
  ['小幸运','比大运气小一号的那种运气。','三个字，青春电影的主题曲。'],
  ['起风了','三个字，空气开始流动的那一刻。','这两年很多人翻唱。'],
  ['平凡之路','四个字，一条一点都不特别的路。','朴树唱的，电影主题曲。'],
  ['光年之外','比一光年还要远的地方。','邓紫棋唱的。'],
  ['后来','两个字，事情过去以后。','刘若英唱的。'],
  ['演员','两个字，在台上演戏的那种职业。','薛之谦唱的。'],
  ['星辰大海','天上的和海里的，四个字——本鲸最喜欢的地方。','四个字，前两个字在天上。'],
  ['漠河舞厅','最北边的城市，加上一个跳舞的地方。','四个字，最后两个字是舞厅。'],
  ['告白气球','表白的时候送出去、会自己飘起来的东西。','周杰伦唱的，四个字。'],
  ['那些年','三个字，怀念从前的时候最常用的开头。','青春电影的主题曲。'],
  ['学猫叫','一首教你模仿一种喵喵叫的动物的歌。','三个字，第一个字是学。'],
  ['少年','两个字，年轻的男孩子。','梦然唱的。'],
  ['遇见','两个字，路上不期而遇。','孙燕姿唱的。'],
  ['匆匆那年','四个字，时间过得飞快的那一年。','王菲唱的，电影主题曲。'],
  ['红色高跟鞋','一种红颜色、鞋跟很高的鞋子。','五个字，蔡健雅唱的。'],
  ['小酒窝','笑起来脸上那个小小的坑。','三个字，林俊杰唱的。'],
  ['爱如潮水','爱像海水一样涨上来——本鲸的专业领域。','四个字，张信哲唱的。'],
  ['年少有为','四个字，年纪轻轻就很有出息。','李荣浩唱的。'],
  ['你的答案','四个字，就是你给出的那个回答。','阿冗唱的。'],
].map(([title,riddle,hint])=>Object.freeze({title,riddle,hint})));

const norm=value=>String(value??'').normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'').toLowerCase();
const START=/^(?:阿鲸|主播)?(?:来|玩|开|我要|我想)?(?:猜歌|猜歌名|猜歌谜|猜个歌)(?:吧|呗|呀|游戏)?$/u;
/** Whether a message asks for a round (「猜歌」「来猜歌名」「玩猜歌谜」). */
export const riddleRequest=text=>START.test(norm(text));

/**
 * start({titles}) → the opening line and card, or null (a round on, too soon after the last, nothing to ask);
 * titles: the songs she can sing now; riddles are drawn only from those, so the winner can ask for it.
 * guess({viewer, name, text}) → {win:true, text, …} when it names the song; {miss:true} when it names another song
 * (a wrong guess is not a letter: in the shows rehearsal 2026-11-08 she answered seven wrong guesses with 「只打歌名
 * 不算点歌」); null for anything else.
 * tick() → a hint or the reveal when due, else null.
 */
export function createSongRiddle({now=()=>Date.now(),random=Math.random,hintMs=25000,revealMs=50000,restMs=90000}={}){
  let round=null,lastEnd=-Infinity,serial=0;const asked=[];
  const card=(item,line)=>({title:'猜歌谜',name:'',item,line,flash:++serial});
  function end(){lastEnd=now();const done=round;round=null;return done;}
  return {
    active:()=>!!round,
    start({titles=[]}={}){
      if(round||now()-lastEnd<restMs)return null;
      const ready=new Set((Array.isArray(titles)?titles:[]).map(norm));
      let pool=RIDDLES.filter(item=>ready.has(norm(item.title))&&!asked.includes(item.title));
      if(!pool.length)pool=RIDDLES.filter(item=>ready.has(norm(item.title)));
      if(!pool.length)return null;
      const item=pool[Math.floor(random()*pool.length)%pool.length];asked.push(item.title);while(asked.length>8)asked.shift();
      round={item,at:now(),hinted:false,misses:0,titles:[...new Set([...RIDDLES.map(r=>norm(r.title)),...ready])].filter(Boolean)};
      return {text:`猜歌谜时间！${item.riddle}猜到歌名就发弹幕，第一个猜对的我点名。`,card:card('？？？',item.riddle.replace(/——.*$/u,'').replace(/[。！]$/u,''))};
    },
    guess({name,text}={}){
      if(!round)return null;const said=norm(text);if(!said)return null;
      if(!said.includes(norm(round.item.title))){if(round.titles.some(title=>title.length>=2&&said.includes(title)&&said.length<=title.length+4)){round.misses++;return {miss:true};}return null;}
      const {item}=end(),who=name||'这位海友';
      return {win:true,text:`${who}答对了！就是《${item.title}》。想听的话，发「点歌 ${item.title}」。`,winner:who,title:item.title,card:{...card(`《${item.title}》`,''),name:who}};
    },
    tick(){
      if(!round)return null;const age=now()-round.at;
      if(age>=revealMs){const {item,misses}=end();return {text:`时间到！答案是《${item.title}》。${misses?`你们猜了${misses}次，差一点。`:'没猜到的，下回再来。'}`,card:card(`《${item.title}》`,'')};}
      if(age>=hintMs&&!round.hinted){round.hinted=true;return {text:`提示一下：${round.item.hint}`,card:card('？？？',round.item.hint.replace(/[。！]$/u,''))};}
      return null;
    },
  };
}
