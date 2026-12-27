// 模型自己答应唱歌（2026-11-24 通宵场复盘）。
// 观众只发了「小半」，模型回「收到，这活我接了，给你把点歌台记上，排到就唱」，又说「这不就正唱着嘛」，其实什么都没点上；
// 观众用中、法、德、英四种语言追问了五次。聊天开不了唱，所以模型一答应：
//   歌单里有这首（她提到的《歌名》或观众自己发的字）→ 真的替观众点上；
//   她提到了《歌名》但还不会 → 这句换成「这首还不会」加几首会唱的；
//   没提具体哪首 → 不动。
// 她在邀请观众自己发「点歌 歌名」的句子不算答应。
export const SONG_PROMISE=/(?:这就|马上|现在就|立马|立刻|排到就|轮到就|等会儿?就)唱|给你唱|唱给你|正(?:在)?唱着|开唱了|起个?头|(?:记|排)上点歌台|点歌台(?:记|排)上|给你(?:记|排)上|这活我接了/u;
const INVITE=/发(?:个|句)?[「“"]?点歌|[「“"]点歌/u;
const LEAD=/^(?:点歌|我想听|想听|我要听|要听|唱一首|唱首|来一首|来首|唱)\s*/u;

/** {named, asked}：她提到的《歌名》和观众发的字（去掉点歌口令和标点）；没答应唱就是 null。 */
export function songPromise(replyText,viewerTexts=[]){
  const text=String(replyText??'');
  if(!SONG_PROMISE.test(text)||INVITE.test(text))return null;
  const named=[...text.matchAll(/《([^《》]{1,40})》/gu)].map(match=>match[1].trim()).filter(Boolean);
  const asked=(Array.isArray(viewerTexts)?viewerTexts:[]).map(value=>String(value??'').normalize('NFKC').trim().replace(LEAD,'').replace(/[\s《》「」“”"'[\]【】!！?？。，,、~～…]+/gu,'')).filter(value=>value&&[...value].length<=20);
  return {named:[...new Set(named)],asked:[...new Set(asked)]};
}

/** 她答应的那首还不会：换成这句（list 是几首会唱的）。 */
export function noSongYetLine(list=[]){
  const titles=(Array.isArray(list)?list:[]).filter(title=>typeof title==='string'&&title.trim()).slice(0,3).map(title=>`《${title.trim().slice(0,20)}》`).join('');
  return titles?`这首本鲸还没学会，先唱会的：${titles}，发「点歌 歌名」就排上。`:'这首本鲸还没学会，等学会了再给你听。';
}
