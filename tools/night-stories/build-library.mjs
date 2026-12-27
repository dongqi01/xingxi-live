#!/usr/bin/env node
// 深夜故事会：把 prototype/data/night-stories/*.json 校验后生成 prototype/public/night-stories-library.js（导演台 import 用）。
// 校验不过的故事整篇不收，并列出原因；有任何问题时退出码为 1，但能收的照样写出去。
//   node tools/night-stories/build-library.mjs            校验并生成
//   node tools/night-stories/build-library.mjs --check    只校验，不写文件
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = path.join(REPO, 'prototype', 'data', 'night-stories');
const TARGET = path.join(REPO, 'prototype', 'public', 'night-stories-library.js');
// 语音合成一句最多 250 字（server.mjs /api/tts）；故事一段控制在 180 字内，留出「刚才讲到……」的提示。
const PART_MAX = 180, PART_MIN = 40, ASK_MAX = 80;
// 人设和平台红线：不承认 AI、不要礼物和钱、不留联系方式；数字和英文语音会念得别扭。
const BANNED = [
  [/人工智能|机器人主播|\bAI\b|大模型|提示词/iu, '提到 AI'],
  // 故事情节里的「礼物」「金子」可以有（麦琪的礼物）；拦的是向观众要：刷礼物、打赏、给本鲸送……
  [/刷礼物|刷个|打赏|充值|音浪|点个关注|(?:给|送)(?:本鲸|主播|阿鲸)|送(?:我|给我)(?:个|一个|点)?(?:礼物|小心心|玫瑰|嘉年华)/u, '向观众要礼物或钱'],
  [/微信|QQ|手机号|加我|私信我/iu, '联系方式'],
  [/[A-Za-z]/u, '英文字母'],
  [/[0-9０-９]/u, '阿拉伯数字'],
  [/[()（）【】\[\]]/u, '括号'],
];

export function checkStory(story) {
  const problems = [];
  if (!story || typeof story !== 'object') return ['不是对象'];
  if (typeof story.id !== 'string' || !/^[a-z0-9][a-z0-9-]{2,60}$/.test(story.id)) problems.push('id 格式不对');
  if (typeof story.title !== 'string' || !story.title.trim() || story.title.length > 40) problems.push('标题缺失或太长');
  if (!['中国', '国外'].includes(story.origin)) problems.push('origin 只能是 中国 / 国外');
  if (story.series !== undefined && (typeof story.series !== 'string' || !Number.isInteger(story.episode) || story.episode < 1)) problems.push('连载要有 series 和正整数 episode');
  if (!Array.isArray(story.parts) || story.parts.length < 3 || story.parts.length > 8) problems.push('段数要在 3–8 之间');
  for (const [i, part] of (Array.isArray(story.parts) ? story.parts : []).entries()) {
    if (typeof part !== 'string') { problems.push(`第 ${i + 1} 段不是文字`); continue; }
    const length = [...part.trim()].length;
    if (length < PART_MIN || length > PART_MAX) problems.push(`第 ${i + 1} 段 ${length} 字（要 ${PART_MIN}–${PART_MAX}）`);
    for (const [pattern, why] of BANNED) if (pattern.test(part)) problems.push(`第 ${i + 1} 段有${why}`);
  }
  if (typeof story.ask !== 'string' || !story.ask.trim() || [...story.ask].length > ASK_MAX) problems.push('结尾问题缺失或太长');
  else for (const [pattern, why] of BANNED) if (pattern.test(story.ask.replace(/扣\s*[12]/gu, ''))) problems.push(`结尾问题有${why}`);
  return problems;
}

export function buildLibrary(files) {
  const stories = [], rejected = [], seen = new Set(), titles = new Map();
  const titleKey = title => String(title || '').replace(/[\s·：:，,。.!！?？]/gu, '');
  for (const file of files) {
    let list;
    try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { rejected.push({file: path.basename(file), id: '-', problems: [`JSON 读不了：${error.message}`]}); continue; }
    for (const story of Array.isArray(list) ? list : []) {
      const problems = checkStory(story);
      if (seen.has(story?.id)) problems.push('id 重复');
      if (story?.series === undefined && titles.has(titleKey(story?.title))) problems.push(`和 ${titles.get(titleKey(story?.title))} 同名，只收一篇`);
      if (problems.length) { rejected.push({file: path.basename(file), id: story?.id ?? '-', title: story?.title, problems}); continue; }
      seen.add(story.id);if (story.series === undefined) titles.set(titleKey(story.title), story.id);
      const clean = {id: story.id, title: story.title.trim(), origin: story.origin, tag: String(story.tag || '').trim(), parts: story.parts.map(part => part.trim()), ask: story.ask.trim()};
      if (story.series !== undefined) Object.assign(clean, {series: story.series, episode: story.episode});
      stories.push(clean);
    }
  }
  return {stories, rejected};
}

function main() {
  const files = fs.existsSync(SOURCE) ? fs.readdirSync(SOURCE).filter(name => name.endsWith('.json')).sort().map(name => path.join(SOURCE, name)) : [];
  const {stories, rejected} = buildLibrary(files);
  for (const item of rejected) console.log(`✖ ${item.file} ${item.id}${item.title ? `《${item.title}》` : ''}：${item.problems.join('；')}`);
  const byOrigin = stories.reduce((count, story) => ({...count, [story.origin]: (count[story.origin] || 0) + 1}), {});
  const byTag = stories.reduce((count, story) => ({...count, [story.tag]: (count[story.tag] || 0) + 1}), {});
  console.log(`收录 ${stories.length} 篇（${Object.entries(byOrigin).map(([k, v]) => `${k} ${v}`).join('，')}）；${Object.entries(byTag).map(([k, v]) => `${k} ${v}`).join('，')}；不收 ${rejected.length} 篇`);
  if (!process.argv.includes('--check')) {
    const body = `// 深夜故事会的故事库（public/night-stories.js 讲）。由 tools/night-stories/build-library.mjs 从 prototype/data/night-stories/*.json 生成，别手改。\nexport const NIGHT_STORY_LIBRARY=Object.freeze(${JSON.stringify(stories, null, 1)}.map(story=>Object.freeze({...story,parts:Object.freeze(story.parts)})));\n`;
    fs.writeFileSync(TARGET, body.replace(/\r\n/g, '\n'));
    console.log(`已写 ${path.relative(REPO, TARGET)}`);
  }
  if (rejected.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
