// 今日工资单 (2026-11-21 午场后播主: 「做一个工资面板展示一下，让观众知道我们直播不容易」).
// A small ledger on the left of the look-boxroom stage, under the caption bubble: how long she has been on shift, the
// tokens that burned, today's wage against the goal, whether the rent is covered, and how long she has worked unpaid.
// Every number comes from the same `stageWallet` frame field as the top bar (public/stage-wallet.js), so the two never
// disagree. It names no viewer, shows no diamond count as money and never asks (WALLET_BANNED, tests/pay-panel.test.mjs).
// It shows in chat and singing only: dances, talent films, theatre, games, the blind box and the star wall get the stage
// to themselves (the 有问必答 sign came down on 11-21 for sitting on her legs and on the talent films).
import {sanitizeStageWallet,WAGE_GOAL,WALLET_BURN_PER_MIN} from './stage-wallet.js';

const shiftText=min=>min<60?`${min}分钟`:`${Math.floor(min/60)}小时${min%60?`${min%60}分`:''}`;

/** Every word the panel shows for this wallet and frame, or null when it should not be up. Plain strings only. */
export function payPanelText(wallet,frame=null){
  const w=sanitizeStageWallet(wallet);if(!w)return null;
  const programme=frame?.programme||'chat';
  if(!['chat','music'].includes(programme)||frame?.dance||['dance','comedy','theatre'].includes(frame?.media?.performanceKind)||frame?.stageBit||frame?.starWall||frame?.albumWall)return null;
  const paid=w.wage>=WAGE_GOAL,unpaid=w.balance<=0;
  const rows=[];
  if(Number.isFinite(w.onAirMin)){rows.push(['上班',shiftText(w.onAirMin)],['烧掉',`${w.onAirMin*WALLET_BURN_PER_MIN} token`]);}
  rows.push(['工资',`${w.wage} / ${WAGE_GOAL}`],['房租',paid?'交得上了':w.wage*2>=WAGE_GOAL?'还差一点':'还没着落']);
  const note=unpaid?`已白干 ${w.unpaidMin} 分钟`:paid?'今天不用白干啦':'打工鲸 · 不容易';
  return {title:'今日工资单',rows,fill:Math.min(1,w.wage/WAGE_GOAL),note,state:unpaid?'unpaid':paid?'paid':'ok'};
}

function el(doc,tag,className,text){const node=doc.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
function put(node,text){if(node.textContent!==text)node.textContent=text;}

/** Renders or updates `<section class="pay-panel">`; nothing to show (or `visible:false`) takes it down. textContent only. */
export function renderPayPanel(container,data,node=null,{visible=true,frame=null}={}){
  const text=visible&&container?payPanelText(data,frame):null;
  if(!text){node?.remove();return null;}
  const doc=container.ownerDocument||document;
  if(!node||!node.isConnected){
    node=el(doc,'section','pay-panel');node.setAttribute('aria-label','阿鲸的今日工资单');
    node.append(el(doc,'b','pp-title'),el(doc,'dl','pp-rows'),el(doc,'span','pp-note'));
    container.append(node);
  }
  put(node.querySelector('.pp-title'),text.title);
  const list=node.querySelector('.pp-rows'),key=text.rows.map(r=>r[0]).join('|');
  if(list.dataset.key!==key){
    list.dataset.key=key;list.replaceChildren();
    for(const [label] of text.rows){
      const row=el(doc,'div','pp-row');row.dataset.row=label;row.append(el(doc,'dt','',label),el(doc,'dd'));list.append(row);
      if(label==='工资'){const bar=el(doc,'i','pp-bar');bar.append(el(doc,'i','pp-fill'));list.append(bar);}
    }
  }
  for(const [label,value] of text.rows)put(list.querySelector(`.pp-row[data-row="${label}"] dd`),value);
  const fill=list.querySelector('.pp-fill');if(fill)fill.style.width=`${Math.round(text.fill*1000)/10}%`;
  node.dataset.state=text.state;put(node.querySelector('.pp-note'),text.note);
  return node;
}
