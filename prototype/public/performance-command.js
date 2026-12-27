// Normalize only the conversational wrapper. Quoted work names remain exact.
export function performanceRequestText(input){
 let value=input.trim();
 for(let i=0;i<8;i++){
  // V31: "给我们/给大家" go before "给我", which used to leave "们唱一首".
  const next=value.replace(/^(?:阿鲸|大肥鱼|请问|请帮我|请|麻烦你|麻烦|拜托你|拜托|帮我|给我们|给大家|为我们|为大家|给我|为我|我想请你|我想让你)[\s，,]*/u,'')
   .replace(/^(?:主播|鲸鲸|小鲸鱼|小肥鱼|鱼鱼)(?:[\s，,：:]+|(?=(?:请|麻烦|拜托|帮我|给我|给我们|给大家|唱|跳|点歌|来一?首|来一?段|我想听|想听|我要听|要听|我想看|想看|你唱|你跳|随便|随机|(?:你)?(?:可不可以|能不能|可以|能否|能))))/u,'')
   .replace(/^(?:你)?(?:可不可以|能不能|可以|能否|能)(?=\s*(?:帮我|给我|为我|给大家|唱|跳|点歌|来一首|(?:随机|随便|随意)(?:唱|跳|点|来)))\s*/u,'');
  if(next===value)break;value=next;
 }
 return value;
}

export function performanceRequestTitle(input){
 let value=input.trim();
 // A complete quoted title may itself end in punctuation or a request particle.
 // Only remove suffixes outside the final closing quote.
 for(let i=0;i<4;i++){
  const next=value.replace(/[。！!？?~～]+$/u,'').trim()
   .replace(/(?:[，,]\s*)?(?:给我听|给大家听|给我看|给大家看|好不好|可以吗|行不行|好吗|行吗|吧|呀|啊|呗|嘛|吗)$/u,'').trim();
  if(next===value)break;value=next;
 }
 return value;
}
