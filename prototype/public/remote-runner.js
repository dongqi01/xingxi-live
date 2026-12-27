// 手机遥控台的指令，在导演页里用页面现成的函数执行（等同于她自己点了那个按钮、在输入框里打了那句话）。
// deps 里每个函数返回 true（做了）、字符串（没做，原因）或 false；没在直播时除了 status 以外一律不做。
// 白名单以外的 kind 这里再拒绝一次：服务端和导演页两头都认同一张表（remote-kinds.js）。
import {REMOTE_KINDS,isRemoteKind,cleanSay,cleanMarkNote} from './remote-kinds.js';
import {getStageClip} from './stage-clips.js';
import {AI_DANCE_CLIPS} from './ai-dance-library.js';
import {stageLightScene} from './stage-light-scenes.js';

export function createRemoteRunner(deps){
  const settle=value=>value===true||value==='done'?'done':`refused:${typeof value==='string'&&value?value:'现在做不了'}`;
  async function execute({kind,value}){
    if(!deps.isPublishing())return '没在直播';
    switch(kind){
      case 'say':{const text=cleanSay(value);return text?deps.say(text):'这句话不合规矩';}
      case 'mark-clip':{const note=cleanMarkNote(value);return note===null?'备注不合规矩':deps.markClip(note);}
      case 'act':return getStageClip(value)?.status==='ready'?deps.act(value):'没有这个才艺片段';
      case 'dance':return AI_DANCE_CLIPS.some(c=>c.id===value&&c.status==='ready')?deps.dance(value):'没有这支舞蹈';
      case 'dance-stop':return deps.danceStop();
      case 'stage-light':return value==='toggle'||value==='off'||stageLightScene(value)?deps.stageLight(value):'没有这个灯光效果';
      case 'next-show':return deps.nextShow();
      case 'song-poll':return deps.songPoll();
      case 'story-now':return deps.storyNow();
      case 'story-skip':return deps.storySkip();
      case 'chat-pause':return deps.chatPause();
      case 'chat-resume':return deps.chatResume();
      case 'song-stop':return deps.songStop();
      case 'song-skip':return deps.songSkip();
      case 'bgm-skip':return deps.bgmSkip();
      case 'bgm-toggle':return deps.bgmToggle();
      case 'ktv-vocal':return deps.ktvVocal();
      case 'patrol-ack':return deps.patrolAck();
      case 'quick-poll':return deps.quickPoll();
      case 'sign-off':return deps.signOff();
      default:return '这个操作遥控台不支持';
    }
  }
  return async function run(command){
    if(!command||!isRemoteKind(command.kind))return 'refused:这个操作遥控台不支持';
    let result;
    try{result=settle(await execute(command));}catch{result='refused:执行出错';}
    try{deps.log?.(`遥控：${REMOTE_KINDS[command.kind]}${result==='done'?'':`（没执行：${result.slice(8)}）`}`);}catch{/* 记录写不上，不影响结果 */}
    return result;
  };
}
