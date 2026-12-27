// V27 short lines Ajing says around a song request: learning a new song, the
// queue, the start and the end of a song, a failed request and the song list.
// Same persona rules as chat replies (lib/reply-style.mjs): short, a little
// cheeky, at most one 本鲸, never an assistant-style offer, never asks for gifts.
import {speakableName} from './speakable-name.js';

const LINES={
 // V39: a title she has not matched to a song in the library is a viewer's own words: it is never spoken or shown
 // (someone could type words she must not say as a song title). Those lines say 「这首」.
 learning:['这首我去找找，有了唱给你听。','这首收到啦，我翻翻歌本。','行，这首先给你找找，备好了就排上。'],
 // V39: said once, when a song has been in the making for more than 25 s and nothing else is being said.
 learnProgress:['这首还在准备，备好了再叫你。','这首我记着呢，准备好就排上。','刚才的点歌还在办，先聊两句。'],
 queued:['《{t}》记下了，前面还有{n}首。','收到，《{t}》排上了，前面还有{n}首。'],
 start:['{who}点的《{t}》，开唱。','《{t}》，听好了。','来，{who}点的《{t}》。'],
 // 2026-11-21 播主：「开唱之前阔以先谦虚说有些歌可能会唱不好」: a song learned this show opens humbly.
 learned:['{who}点的《{t}》是刚学的，唱不好大家别笑，本鲸尽力了。','《{t}》现学的，可能有点生，听个乐呵就行。','这首刚学会，唱砸了别截图啊……《{t}》，来了。'],
 startGentle:['《{t}》，慢慢听。','{who}点的《{t}》，安静听我唱。'],
 startLively:['《{t}》，来点精神的。','{who}点的《{t}》，跟上节拍。'],
 startRap:['《{t}》说唱版，节拍给我稳住。','呦，{who}点的《{t}》。'],
 startLullaby:['《{t}》晚安版，我小声点唱。','唱完《{t}》就去睡，说好了。'],
 startExcerpt:['《{t}》先来一段。','《{t}》唱最好听的那段。'],
 startFullClip:['《{t}》现场先唱五十秒精华段，整首我下播慢慢练，听着！','{who}点的《{t}》目前只有副歌精华版，先把最抓耳的唱给你。'],
 finish:['唱完了。……掌声呢？','好了，这首交差。','怎么样，本鲸唱得还行吧？'],
 finishLively:['呼——累死我了。','嗨完了，喝口水先。'],
 finishRap:['呦，收工。','这节奏，还行吧？'],
 finishLullaby:['好了，都去睡觉。晚安。','……唱完了，睡吧。'],
 finishExcerpt:['先唱这一段，想听整首再点。'],
 // A song made while the room waits is only its chorus (lib/song-excerpt.mjs): the close does not promise the whole song.
 finishClip:['副歌给你唱完了，这首就到这。','最好听的那段唱完啦。','这段副歌，听过瘾了没？'],
 // A request that waits for the singing card: how many are ahead and about how long ({w} is waitWords()).
 waitTurn:['这首排在后面，前面还有{n}首，{w}能轮到。','前面还有{n}首在排，你这首{w}。','排上了，前面{n}首，{w}。'],
 failed:['这首这回没学会，嗓子没跟上。会唱的有{list}，直接点。','这首没学成……先听{list}吧。'],
 failedEmpty:['这首这回没学会，嗓子没跟上，晚点再点。'],
 // 2026-11-21 播主：「这种歌很奇怪，唱不来的就阔以不唱了」 (a Japanese song came out badly): she says so and skips it.
 cantSing:['日语韩语歌本鲸嗓子还没练顺，不献丑了。会唱的有{list}，直接点。','这首外语的我唱出来怪怪的，先不糊弄你。{list}倒是拿手，点一首？'],
 // 2026-11-21 播主：「有些太低应、太奇怪或者节奏太快直接委婉拒绝」 (audience-performance.js singCheck).
 tooLow:['《{t}》调太低了，本鲸这嗓子够不着，不糟蹋好歌了，换一首？会唱的有{list}。','这首得用低音炮唱，本鲸天生小嗓门，先欠着。{list}倒是拿手，点一首？'],
 tooFast:['《{t}》节奏太快了，本鲸舌头打结，不糟蹋好歌了，换一首？会唱的有{list}。','这首嘴皮子得开二倍速，本鲸跟不上，先记下了。想听现成的有{list}。'],
 // 2026-11-21 早场播主「不现学，记下来」: a song not on the curated list is not learned on air; it goes on the wish list.
 notPracticed:['这首本鲸还没练好，记小本本上了，练好了下次唱给你。现在拿手的有{list}。','这首还在练，不拿半成品糊弄你，先记下了。{list}倒是练熟了，点一首？','这首我还没练顺，记进想听清单，下播就去练。想听现成的有{list}。'],
 // Songs are SONG_GAP_MS apart (song-requests.js): the receipt says about when this one starts ({w} is waitWords()).
 nextIn:['《{t}》排上了，{w}开唱，先陪本鲸聊会儿。','记下了，《{t}》{w}唱，这会儿想聊啥直接发。'],
 busy:['这首现在学不了，歌本正忙着呢。会唱的有{list}，直接点。','这首现在学不了……先听{list}吧，直接点。'],
 busyEmpty:['这首现在学不了，过会儿再点试试。'],
 notFound:['这首我还不会。现在能唱{list}，发「点歌 歌名」。','这首还没学会……{list}倒是会，点一首？','这首不会，不骗你。会唱的有{list}，直接点。'],
 notFoundEmpty:['这首我还不会，换一首试试？'],
 // Asked for while she was singing (she never talks over a song): said once the song is over.
 notFoundLate:['刚才点的那首我还不会。现在能唱{list}，发「点歌 歌名」。','唱歌时有人点的歌我还不会……{list}倒是会。'],
 // A computer that has no songs and cannot learn any (first live show 2026-11-10): she says so instead of asking for a title.
 noSongs:['今天歌本没带出门，唱不了歌，不骗你。聊天管够。','今天唱不了歌，歌本落在家了……先陪你聊会儿。'],
 unavailable:['这首今天唱不了，过会儿发「歌单」看能换哪首。'],
 // Several songs fit the words and nobody is at the desk to choose: she names them (library titles) and asks.
 whichOne:['你说的是哪首？有{list}，发「点歌 全名」。','像的有好几首：{list}。发全名我就唱。'],
 // A request the queue turned down still gets an answer.
 oneAtATime:['你点的那首还排着呢，唱完再点下一首。','一人一首排着来，你那首还没唱呢。'],
 // 2026-11-21: one viewer may have up to three songs waiting (song-requests.js SONG_REQUESTS_PER_VIEWER).
 perViewerFull:['你点的那首还排着呢，唱完再点下一首。','一人一首排着来，你那首还没唱呢，先陪我聊会儿。'],
 queuedMore:['《{t}》也记下了，这是你排的第{k}首，前面还有{n}首。','收到，《{t}》排上了，你一共排了{k}首，前面还有{n}首。'],
 wait:['慢点慢点，一首一首发，我都记着呢。','别急，刚记下你那首，隔几秒再点下一首。'],
 queueFull:['歌单排满了，等唱掉几首再点。','排队的歌太多了，过会儿再点。'],
 // A bare title never reaches the song queue, so the lines teach 「点歌 歌名」.
 catalog:['现在会唱{n}首，比如{list}。想听哪首，发「点歌 歌名」。','{n}首备好了，比如{list}。发「点歌 歌名」就能排上。'],
 catalogEmpty:['这会儿没有备好的歌。发「点歌 歌名」，我试着找找。'],
 catalogUnknown:['歌单这会儿没查到，过会儿发「歌单」再看。先陪我聊两句？'],
 askTitle:['唱哪首？发「点歌 歌名」，比如「点歌 {t}」。','想听什么？发「点歌 {t}」这样就行。'],
 // "唱两句""随便唱一首": no title, so she picks; the start line then names the song.
 // Start lines for a song she picked herself ("唱两句"), and the close of a song sung as a gift (birthday).
 startPicked:['没说唱哪首？那就《{t}》，来一段。','随便唱？那就听我的——《{t}》。','行，挑一首拿手的：《{t}》。'],
 // V39: the title was one character off, or only part of a title: she says which song she took it for.
 startGuessed:['你说的是《{t}》吧？开唱。','猜你想听的是《{t}》，听好了。','应该是《{t}》吧，{who}，这就唱。'],
 finishDedicated:['这一段，送给{who}。','唱完啦，这首送给{who}的。'],
 // After a viewer's dance request (the dance itself has no voice over it).
 // V28: every dance ends out of breath (the app pairs these with the catch_breath clip):
 // a viewer's request is thanked, a dedication named, a programme dance only breathes;
 // an 8-second reference dance barely does.
 danceDone:['呼——《{t}》跳完啦，谢谢{who}点的舞。','跳完了……心跳有点快。谢谢{who}点的《{t}》。','呼，《{t}》收工！{who}，这支还行吧？'],
 danceDoneLight:['《{t}》跳完啦，谢谢{who}。','短短一支，{who}点的，收工！'],
 danceFilmDone:['跳完了，这支不加钱吗？','《{t}》跳完！我去喝口水，账本还摊着呢。','看见没？本鲸连喘气都踩着拍子。'],
 replicaFilmDone:['汐姐下班了，我回来接着干活。','《{t}》跳完了，汐姐收工，换我上班。','我回来了。刚才那支《{t}》，还行吧？'],
 pianoDone:['《{t}》弹完啦，深海琴房收工，回来接着营业。','这首《{t}》弹完了，本鲸的琴技还行吧？'],
 // The dedication was said when the dance began (and stays on screen), so the close does not repeat it.
 danceDedicated:['呼——跳完啦。{who}，收好。','跳完了……{who}，这支还满意吗？','呼——尾巴都甩酸了。{who}，喜欢吗？'],
 danceRest:['呼——等我缓缓。','跳完了……心跳有点快。','呼，尾巴都甩酸了。'],
 danceRestLight:['呼，短的就是轻松。','这支短，气都不带喘。'],
 // V30 舞者登台: a replica dance is danced by the maid dancer while Ajing watches from off
 // stage, so she comes back as the host — no panting (these kinds are not "dance*").
 replicaDone:['《{t}》跳完啦，汐姐鞠躬下台。谢谢{who}点的舞。','好看吧？{who}点的《{t}》，本鲸在台下都看呆了。','《{t}》收工！{who}，这支还满意吗？'],
 replicaDedicated:['《{t}》跳完啦。{who}，收好。','汐姐跳完了。{who}，这支是送你的。'],
 replicaRest:['《{t}》跳完啦，本鲸回来营业。','看完了，该本鲸上班了。'],
};
// Face and voice per kind; expressions follow character-catalog.js (E01–E16).
const MOODS={
 learning:{emotion:'thinking',expressionId:'E13',voiceStyle:'gentle'},learnProgress:{emotion:'thinking',expressionId:'E13',voiceStyle:'gentle'},queued:{emotion:'warm',expressionId:'E12',voiceStyle:'gentle'},
 start:{emotion:'happy',expressionId:'E05',voiceStyle:'lively'},learned:{emotion:'happy',expressionId:'E15',voiceStyle:'lively'},
 startGentle:{emotion:'warm',expressionId:'E12',voiceStyle:'gentle'},startLively:{emotion:'happy',expressionId:'E14',voiceStyle:'lively'},
 startRap:{emotion:'happy',expressionId:'E05',voiceStyle:'lively'},startLullaby:{emotion:'warm',expressionId:'E12',voiceStyle:'shy'},
 startExcerpt:{emotion:'happy',expressionId:'E05',voiceStyle:'lively'},startFullClip:{emotion:'happy',expressionId:'E14',voiceStyle:'lively'},
 finish:{emotion:'happy',expressionId:'E16',voiceStyle:'lively'},finishLively:{emotion:'happy',expressionId:'E14',voiceStyle:'lively'},
 finishRap:{emotion:'happy',expressionId:'E05',voiceStyle:'lively'},finishLullaby:{emotion:'tired',expressionId:'E06',voiceStyle:'shy'},
 finishExcerpt:{emotion:'warm',expressionId:'E12',voiceStyle:'gentle'},finishClip:{emotion:'happy',expressionId:'E16',voiceStyle:'lively'},waitTurn:{emotion:'warm',expressionId:'E12',voiceStyle:'gentle'},
 failed:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},failedEmpty:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},
 busy:{emotion:'shy',expressionId:'E04',voiceStyle:'gentle'},busyEmpty:{emotion:'shy',expressionId:'E04',voiceStyle:'gentle'},
 notPracticed:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},tooLow:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},tooFast:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},cantSing:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},notFound:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},notFoundEmpty:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},
 notFoundLate:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},noSongs:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},unavailable:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},whichOne:{emotion:'thinking',expressionId:'E13',voiceStyle:'gentle'},
 oneAtATime:{emotion:'warm',expressionId:'E12',voiceStyle:'gentle'},perViewerFull:{emotion:'warm',expressionId:'E12',voiceStyle:'gentle'},queuedMore:{emotion:'warm',expressionId:'E12',voiceStyle:'gentle'},wait:{emotion:'tired',expressionId:'E06',voiceStyle:'gentle'},queueFull:{emotion:'warm',expressionId:'E12',voiceStyle:'gentle'},
 startGuessed:{emotion:'happy',expressionId:'E05',voiceStyle:'lively'},
 catalog:{emotion:'happy',expressionId:'E05',voiceStyle:'lively'},catalogEmpty:{emotion:'shy',expressionId:'E04',voiceStyle:'shy'},catalogUnknown:{emotion:'thinking',expressionId:'E13',voiceStyle:'gentle'},
 askTitle:{emotion:'thinking',expressionId:'E13',voiceStyle:'gentle'},startPicked:{emotion:'happy',expressionId:'E05',voiceStyle:'lively'},finishDedicated:{emotion:'warm',expressionId:'E16',voiceStyle:'gentle'},
 danceDone:{emotion:'happy',expressionId:'E14',voiceStyle:'lively'},danceDoneLight:{emotion:'happy',expressionId:'E14',voiceStyle:'lively'},
 replicaDone:{emotion:'happy',expressionId:'E14',voiceStyle:'lively'},danceFilmDone:{emotion:'happy',expressionId:'E14',voiceStyle:'lively'},replicaFilmDone:{emotion:'happy',expressionId:'E14',voiceStyle:'lively'},pianoDone:{emotion:'warm',expressionId:'E16',voiceStyle:'gentle'},replicaDedicated:{emotion:'warm',expressionId:'E16',voiceStyle:'gentle'},replicaRest:{emotion:'happy',expressionId:'E05',voiceStyle:'lively'},
 danceDedicated:{emotion:'warm',expressionId:'E16',voiceStyle:'gentle'},danceRest:{emotion:'happy',expressionId:'E14',voiceStyle:'gentle'},danceRestLight:{emotion:'happy',expressionId:'E14',voiceStyle:'lively'},
};
export const SONG_LINE_KINDS=Object.freeze(Object.keys(LINES));
const titles=list=>list.map(title=>`《${title}》`).join('');

// A question about capability is a reply. It never starts a song or consumes a queue slot.
export function asksSingingAbility(text){
 return /^(?:(?:请问|大肥鱼|阿鲸|你)[，,\s]*)*(?:到底)?(?:(?:会不会|能不能|会|能|可以)(?:唱(?:歌)?|播放音乐)(?:吗|么|不)?|唱歌(?:吗|么|[？?])|不是说唱歌[？?，,。\s]*又说不唱歌)[呀啊呢？?！!。\s]*$/u.test(text);
}

export function catalogLineKind(ready,engineReady){
 if(ready.length)return 'catalog';
 return engineReady===true?'catalogEmpty':engineReady===false?'noSongs':'catalogUnknown';
}

/** One line of a kind; index rotates the templates so repeats are rare. */
export function songLine(kind,{t='',who='',n=0,w='',k=0,list=[]}={},index=0){
 let key=kind;
 if(['failed','busy','notFound','catalog'].includes(kind)&&!list.length)key=kind+'Empty';
 const options=LINES[key]||LINES.start,template=options[((index%options.length)+options.length)%options.length];
 const text=template.replaceAll('{t}',String(t).slice(0,40)).replaceAll('{who}',speakableName(who,{fallback:'海友'})).replaceAll('{n}',String(n)).replaceAll('{w}',String(w)).replaceAll('{k}',String(k)).replaceAll('{list}',titles(list.slice(0,6)));
 return {text,kind:key,...(MOODS[key]||MOODS.start)};
}
/** Start-of-song kind: a newly learned song, the requested style, or an excerpt. */
export function startKind({learned=false,style=null,excerpt=false,wantsFull=false,clipOnly=false}={}){
 if(wantsFull&&(clipOnly||excerpt))return 'startFullClip';
 if(excerpt)return 'startExcerpt';if(style==='rap')return 'startRap';if(style==='lullaby')return 'startLullaby';
 if(learned)return 'learned';if(style==='lively')return 'startLively';if(style==='gentle')return 'startGentle';return 'start';
}
// How long to wait, as she would say it: 「大概40秒」, 「一分钟左右」, 「两分钟左右」.
export function waitWords(seconds){
 const s=Number.isFinite(seconds)?Math.max(0,seconds):0;
 if(s<=50)return `大概${Math.max(10,Math.round(s/10)*10)}秒`;
 const minutes=Math.max(1,Math.round(s/60));
 return `${['','一','两','三','四','五','六','七','八','九'][minutes]||String(minutes)}分钟左右`;
}
/** clip: the song is only a chorus excerpt (song.excerpt). */
export function finishKind({style=null,excerpt=false,clip=false}={}){
 if(clip)return 'finishClip';if(excerpt)return 'finishExcerpt';return {lively:'finishLively',rap:'finishRap',lullaby:'finishLullaby'}[style]||'finish';
}
