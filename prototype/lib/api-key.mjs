// Normalize copy/paste artifacts, never log or return the submitted credential.
export function normalizeApiKey(input) {
  const fail=(code,message)=>{throw Object.assign(new Error(message),{status:400,code,retryable:false});};
  if(typeof input!=='string'||input.length>1024)fail('API_KEY_FORMAT','请粘贴完整的 DeepSeek API Key。');
  let value=input.replace(/[\u200B-\u200D\u2060\uFEFF]/g,'').trim();
  for(let i=0;i<3;i++){
    value=value.replace(/^Authorization\s*:\s*/i,'').replace(/^Bearer\s+/i,'').trim();
    if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'"))||
       (value.startsWith('“')&&value.endsWith('”'))||(value.startsWith('‘')&&value.endsWith('’')))value=value.slice(1,-1).trim();
  }
  if(/[*•●…]|\.{2,}/.test(value))fail('API_KEY_MASKED','粘贴的是隐藏或截断的密钥。请复制创建时的完整 API Key，不能使用列表里的遮罩内容。');
  value=value.replace(/\s/g,'');
  if(/^Bearer$/i.test(value))value='';
  if(!value)fail('API_KEY_EMPTY','请先填写完整 API Key；空白输入不会清除已保存的连接。');
  if(value.length>256||!/^[A-Za-z0-9_-]+$/.test(value))fail('API_KEY_FORMAT','API Key 含无效字符。请只复制完整密钥，或使用 Bearer 后的密钥。');
  return value;
}
