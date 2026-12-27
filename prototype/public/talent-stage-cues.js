import {LIKE_SHOW_TITLE} from './gift-shows.js';
import {getDanceById} from './dance-library.js';
import {getShortTheatreClip} from './short-theatre-library.js';

const clean = value => typeof value === 'string' ? value.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f]/gu, ' ').replace(/\s+/gu, ' ').trim() : '';
const short = value => Array.from(clean(value)).slice(0, 24).join('');
const seconds = value => Number.isFinite(value) && value >= 0 ? value : null;
const clock = value => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`;
const hidden = () => ({visible:false, progress:null, time:'', label:'', next:''});

// Read the authoritative media cursor; never invent a countdown from wall time.
// A queued act is a request, not a promise of when the host will start it.
export function buildTalentStageCues(frame) {
  if (!frame || !['music','theatre'].includes(frame.programme)) return hidden();
  let time, duration, state, label, next = '';
  if (frame.programme === 'theatre') {
    const media = frame.theatre, clip = getShortTheatreClip(media?.id);
    if (!clip || clip.status !== 'ready') return hidden();
    // A dance film fills the frame: a time bar here would sit across the dancer's face.
    if (clip.kind === 'dance-mv' || clip.kind === 'stage-clip') return hidden();
    time = media.currentTime; duration = clip.verification?.duration; state = media.state;
    label = clip.kind === 'piano' ? '深海琴房' : '小剧场';
    const queued = getShortTheatreClip(media.queue?.next?.id);
    if (queued?.status === 'ready') next = `候场 · ${queued.title}`;
  } else if (frame.dance?.id) {
    const routine = getDanceById(frame.dance.id);
    if (!routine) return hidden();
    // A gift show counts its own ten seconds, not its place in the routine it was cut from.
    const cutFrom = frame.dance.cutFrom || 0;
    time = frame.dance.time - cutFrom; duration = routine.duration - cutFrom; state = frame.dance.playing ? 'playing' : 'paused';
    label = frame.dance.showTitle ? (frame.dance.showTitle === LIKE_SHOW_TITLE ? '点赞节目' : '礼物节目') : routine.sourceType==='reference-retargeted'?'参考短舞':routine.sourceType==='video-replica'?'复刻舞 · 原声':'原创舞蹈';
    const queued = getDanceById(frame.dance.next?.id);
    if (queued) next = `候场 · ${queued.title}`;
  } else {
    const media = frame.media;
    if (!media || !clean(frame.songRequests?.current?.title || media.title)) return hidden();
    time = media.time; duration = media.duration; state = media.state;
    label = media.performanceKind === 'singing' ? '演唱时间' : '音乐时间';
    const title = short(frame.songRequests?.next?.title);
    if (title) next = `候场 · ${title}`;
  }
  if (!['ready','starting','playing','buffering','waiting','paused','ended'].includes(state)) return hidden();
  if (seconds(duration) === null || duration <= 0 || seconds(time) === null) return hidden();
  time = Math.min(duration, time);
  if (state === 'paused') label = '暂停 · 保留进度';
  else if (['buffering','waiting'].includes(state)) label = '缓冲 · 等一等';
  else if (state === 'ended') label = '本场谢幕';
  else if (['ready','starting'].includes(state)) label = '准备开演';
  return {visible:true, progress:time / duration, time:`${clock(time)} / ${clock(duration)}`, label, next};
}
