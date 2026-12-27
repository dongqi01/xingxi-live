// Stage overlays for V27 interaction: the viewer poll card and the gift→action
// legend. The studio stage and the OBS page both call these with the same data,
// so what viewers see in the live room matches the operator's preview.
import {filmGiftLegend} from './gift-reactions.js';
import {AI_DANCE_CLIPS} from './ai-dance-library.js';
import {formatLikes} from './like-milestones.js';
import {formatPoints,WAGE_UNIT} from './wage-board.js';
import {POLL_RESULT_MS} from './live-poll.js';

// A finished poll's card leaves once; the OBS page keeps receiving that poll in every frame
// and used to put the card back every six seconds until the next poll (V30 rehearsal).
const dismissed=new Set();
const node=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;};

/** Creates, updates or removes the poll card; returns the card element or null. */
export function renderPollCard(container,poll,card=null){
  if(!container)return null;
  if(!poll||(poll.finished&&dismissed.has(poll.id))){card?.remove();return null;}
  const size=Math.max(2,Math.min(3,poll.options?.length||2));
  if(!card||!card.isConnected||card.dataset.pollId!==poll.id||card.querySelectorAll('.stage-poll-option').length!==size){
    card?.remove();card=node('section','stage-poll');card.dataset.pollId=poll.id;card.setAttribute('aria-live','polite');
    card.append(node('p','stage-poll-host'),node('p','stage-poll-question'));
    for(let i=0;i<size;i++){const row=node('div','stage-poll-option');row.append(node('span','stage-poll-key',String(i+1)),node('span','stage-poll-label'),node('span','stage-poll-bar'),node('span','stage-poll-count'));row.querySelector('.stage-poll-bar').append(node('i'));card.append(row);}
    card.append(node('p','stage-poll-hint'));container.append(card);
  }
  if(poll.finished){
    if(!card.dataset.finishedAt)card.dataset.finishedAt=String(Date.now());
    if(!poll.closing&&Date.now()-Number(card.dataset.finishedAt)>POLL_RESULT_MS){dismissed.add(poll.id);if(dismissed.size>50)dismissed.delete(dismissed.values().next().value);card.remove();return null;}
  }
  const total=poll.counts.reduce((sum,n)=>sum+(n||0),0);
  card.querySelector('.stage-poll-host').textContent=poll.finished?'投票结果':`${poll.extended?'再等一会':poll.host+'发起投票'} · ${Math.ceil(poll.remainingMs/1000)} 秒`;
  card.querySelector('.stage-poll-question').textContent=poll.question;
  card.querySelectorAll('.stage-poll-option').forEach((row,i)=>{
    row.querySelector('.stage-poll-label').textContent=poll.options[i]??'';
    row.querySelector('.stage-poll-count').textContent=String(poll.counts[i]??0);
    row.querySelector('.stage-poll-bar i').style.width=`${Math.round((poll.counts[i]??0)/Math.max(1,total)*100)}%`;
    row.classList.toggle('is-winner',poll.finished&&poll.winner===i);
  });
  let hint=size>2?'发 1、2 或 3 投票':'发 1 或 2 投票';
  if(poll.finished){
    if(poll.cancelled)hint='本轮已取消';
    else if(!total)hint='本轮结束';
    else if(!Number.isInteger(poll.winner))hint='双方同票';
    else hint=`本轮选中「${poll.options[poll.winner]}」`;
  }else if(poll.receipt){
    const {choice,kind}=poll.receipt;
    const action={new:'已收票',change:'已改投',repeat:'已投过'}[kind];
    if(action&&poll.options[choice])hint=`${action} · ${choice+1} ${poll.options[choice]}`;
  }
  card.querySelector('.stage-poll-hint').textContent=hint;
  card.classList.toggle('is-finished',!!poll.finished);
  return card;
}

/** The "扣1" roll-call counter while it runs: viewers see their 1s add up. */
export function renderRollCallCard(container,roll,card=null){
  if(!container)return null;
  if(!roll){card?.remove();return null;}
  if(!card||!card.isConnected){card=node('section','stage-rollcall');card.setAttribute('aria-live','polite');card.append(node('p','stage-rollcall-title'),node('p','stage-rollcall-count'),node('p','stage-rollcall-hint'));container.append(card);}
  const label=String(roll.label||'报数').slice(0,8),count=Math.max(0,Math.floor(roll.count||0));
  // A closed luck or birthday wall stays a moment with its total and a shower of petals or confetti.
  card.toggleAttribute('data-done',roll.done===true);
  card.querySelector('.stage-rollcall-title').textContent=roll.done?`${label} · 完成`:`${label} · 还剩 ${Math.ceil((roll.remainingMs||0)/1000)} 秒`;
  card.querySelector('.stage-rollcall-hint').textContent=roll.done?'':String(roll.hint||'发 1 报到').slice(0,12);
  card.querySelector('.stage-rollcall-count').textContent=roll.done?`共 ${count} 人`:`已有 ${count} 人`;
  if(roll.done&&EFFECTS.has(roll.effect)&&container.dataset.effectSerial!==String(roll.serial)){container.dataset.effectSerial=String(roll.serial);showEffect(container,roll.effect);}
  return card;
}

const EFFECTS=new Set(['petals','confetti']);
/** About four seconds of falling petals or confetti over the stage; each piece varies its lane and timing. */
function showEffect(container,effect){
  const layer=node('div','stage-effect');layer.dataset.effect=effect;layer.setAttribute('aria-hidden','true');
  for(let i=0;i<18;i++){const piece=node('i','stage-effect-piece');piece.style.setProperty('--x',`${(i*37+11)%100}%`);piece.style.setProperty('--delay',`${(i*173)%1400}ms`);piece.style.setProperty('--drift',`${((i*53)%40)-20}px`);piece.style.setProperty('--hue',String((i*47)%360));layer.append(piece);}
  container.append(layer);setTimeout(()=>layer.remove(),4600);
}

/** The always-on programme list: what each gift buys; created once per container. */
export function renderGiftLegend(container){
  if(!container||container.querySelector('.stage-gift-legend'))return container?.querySelector('.stage-gift-legend')||null;
  const panel=node('aside','stage-gift-legend');panel.append(node('p','stage-gift-legend-title','送礼看节目'));
  const list=node('ul');for(const item of filmGiftLegend(AI_DANCE_CLIPS)){const li=node('li');li.append(node('span','',item.price?`${item.gift} ${item.price}`:item.gift),node('b','',item.label));list.append(li);}
  panel.append(list,node('p','stage-gift-legend-next'));container.append(panel);renderGiftNext(panel,'');return panel;
}
/** The line under the list: whose show is up next. Empty hides it. */
export function renderGiftNext(panel,text){
  const line=panel?.querySelector('.stage-gift-legend-next');if(!line)return;
  const value=String(text||'').slice(0,40);if(line.textContent!==value)line.textContent=value;line.hidden=!value;
}

/** The VIP prestige board (stage 3.2): up to three names and their 鱼粮. Empty removes it. */
export function renderWageBoard(container,rows,card=null){
  if(!container)return null;
  const list=Array.isArray(rows)?rows.slice(0,3):[];
  if(!list.length){card?.remove();return null;}
  if(!card||!card.isConnected){card=node('section','stage-wageboard');card.append(node('p','stage-wageboard-title','👑 本场贵宾榜'),node('ol'),node('p','stage-perkcard-foot','发「我在哪」看深海星光墙'));container.append(card);}
  const key=JSON.stringify(list);if(card.dataset.key===key)return card;card.dataset.key=key;
  const ol=card.querySelector('ol');ol.replaceChildren(...list.map(row=>{const li=node('li');li.append(node('span','stage-wageboard-name',String(row.name||'').slice(0,8)),node('b','',`${formatPoints(row.points)}${WAGE_UNIT}`));return li;}));
  return card;
}

/** "现学中" badge while a requested song is still being made (no progress bar existed on OBS). */
export function renderLearningBadge(container,current,badge=null){
  if(!container)return null;
  if(!current?.learning){badge?.remove();return null;}
  if(!badge||!badge.isConnected){badge=node('p','stage-learning');badge.setAttribute('aria-live','polite');container.append(badge);}
  badge.textContent=`♪ 现学中：《${String(current.title||'').slice(0,24)}》${current.requester?` · ${String(current.requester).slice(0,8)} 点的`:''}`;
  return badge;
}

/** The like goal: what the next target unlocks and how far the room has got. */
export function renderLikeGoalCard(container,goal,card=null){
  if(!container)return null;
  if(!goal||!(goal.target>0)){card?.remove();return null;}
  if(!card||!card.isConnected){card=node('section','stage-likegoal');card.append(node('p','stage-likegoal-title'),node('p','stage-likegoal-count'),node('span','stage-likegoal-bar'));card.querySelector('.stage-likegoal-bar').append(node('i'));container.append(card);}
  const total=Math.max(0,Math.floor(goal.total||0));
  card.querySelector('.stage-likegoal-title').textContent=`点赞目标 · ${String(goal.label||'').slice(0,8)}`;
  // Reached but waiting for the gap between goals: say so instead of "2100 / 2000".
  card.querySelector('.stage-likegoal-count').textContent=total>=goal.target?`${formatLikes(goal.target)} 已达成`:`${formatLikes(total)} / ${formatLikes(goal.target)}`;
  card.querySelector('.stage-likegoal-bar i').style.width=`${Math.min(100,Math.round(total/goal.target*100))}%`;
  return card;
}
