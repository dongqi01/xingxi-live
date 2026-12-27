// 手机遥控台：手机能做的事是这张写死的白名单。服务端（lib/remote-control.mjs）、导演页（remote-runner.js）和手机页
// （remote.js）用同一张表，白名单以外的 kind 哪一头都不认。没有「开始或停止画面输出」「清空信箱」「设置」「礼物」「文件」。
export const REMOTE_KINDS=Object.freeze({
  say:'替她说一句',act:'点名才艺',dance:'点名舞蹈','dance-stop':'停止舞蹈','stage-light':'舞台灯光',
  'next-show':'下一个节目','song-poll':'三首投票点歌','story-now':'剧情：现在就演','story-skip':'剧情：跳过',
  'chat-pause':'暂停对话','chat-resume':'继续对话','song-stop':'停止演唱','song-skip':'切歌','ktv-vocal':'切换原唱垫音',
  'bgm-skip':'换首背景音乐','bgm-toggle':'开关背景音乐',
  'mark-clip':'标记高光','patrol-ack':'已巡检伴侣','quick-poll':'快问快答','sign-off':'下班'
});
export const REMOTE_SAY_MAX=60;
export const REMOTE_NOTE_MAX=40;
const CONTROL=/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
/** 一句话：去掉首尾空白后 1–60 个字；带控制字符或换行的不收（返回 null），不是悄悄改掉。 */
export function cleanSay(value){
  if(typeof value!=='string'||value.length>400||CONTROL.test(value))return null;
  const text=value.trim(),length=[...text].length;
  return length>=1&&length<=REMOTE_SAY_MAX?text:null;
}
/** 切片打标备注：可留空（返回 ''），填了则 1–40 个字且不含控制字符或换行。 */
export function cleanMarkNote(value){
  if(value===undefined||value===null||value==='')return '';
  if(typeof value!=='string'||value.length>200||CONTROL.test(value))return null;
  const text=value.trim(),length=[...text].length;
  return length<=REMOTE_NOTE_MAX?text:null;
}
export const isRemoteKind=kind=>typeof kind==='string'&&Object.hasOwn(REMOTE_KINDS,kind);
export const REMOTE_ID=/^[A-Za-z0-9_-]{8,64}$/;
