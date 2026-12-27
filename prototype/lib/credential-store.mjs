import path from 'node:path';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';

const PROJECT_ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const MAX_CIPHERTEXT_BYTES=64*1024;
const ERROR_MESSAGES={
  CREDENTIALS_UNSUPPORTED:'当前系统不支持 Windows 用户凭据加密，未保存明文。',
  CREDENTIALS_INVALID:'本地凭据格式无效，请重新连接。',
  CREDENTIALS_ENCRYPT:'无法加密本地凭据，原有文件未改变。',
  CREDENTIALS_DECRYPT:'无法解密本地凭据，请使用保存时的 Windows 用户重新连接。',
  CREDENTIALS_READ:'无法读取本地凭据文件，请检查文件访问权限。',
  CREDENTIALS_WRITE:'无法保存本地凭据，原有文件未改变。',
  CREDENTIALS_CLEAR:'无法清除本地凭据文件，请检查文件访问权限。',
};
function failure(code){return Object.assign(new Error(ERROR_MESSAGES[code]),{code});}
function credentials(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.apiKey!=='string'||typeof value.model!=='string')throw failure('CREDENTIALS_INVALID');
  const apiKey=value.apiKey.trim(),model=value.model.trim();
  if(!/^[\x21-\x7e]{1,512}$/.test(apiKey)||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(model))throw failure('CREDENTIALS_INVALID');
  return {apiKey,model};
}

// These scripts are constant. Credentials never appear in process arguments,
// environment variables or a temporary plaintext file. The pipe carries base64
// solely as transport encoding; DPAPI performs the actual encryption.
function dpapiScript(operation){
  return `$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Security
  $inputBytes = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())
  $resultBytes = [System.Security.Cryptography.ProtectedData]::${operation}($inputBytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)
  [Console]::Out.Write([Convert]::ToBase64String($resultBytes))
  [Array]::Clear($inputBytes, 0, $inputBytes.Length)
  [Array]::Clear($resultBytes, 0, $resultBytes.Length)
} catch {
  [Console]::Error.Write('DPAPI operation failed')
  exit 1
}`;
}
function currentUserDpapi(operation,input){
  const code=operation==='Protect'?'CREDENTIALS_ENCRYPT':'CREDENTIALS_DECRYPT';
  if(process.platform!=='win32')return Promise.reject(failure('CREDENTIALS_UNSUPPORTED'));
  if(!Buffer.isBuffer(input)||!input.length||input.length>MAX_CIPHERTEXT_BYTES)return Promise.reject(failure(code));
  const executable=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const command=Buffer.from(dpapiScript(operation),'utf16le').toString('base64');
  return new Promise((resolve,reject)=>{
    let child,done=false,stdout='';
    const finish=(error,result)=>{if(done)return;done=true;clearTimeout(timer);error?reject(error):resolve(result);};
    const timer=setTimeout(()=>{child?.kill();finish(failure(code));},20000);
    try{child=spawn(executable,['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',command],{windowsHide:true,stdio:['pipe','pipe','ignore']});}
    catch{finish(failure(code));return;}
    child.on('error',()=>finish(failure(code)));
    child.stdin.on('error',()=>finish(failure(code)));
    child.stdout.on('data',chunk=>{
      if(done)return;
      stdout+=chunk.toString('ascii');
      if(stdout.length>MAX_CIPHERTEXT_BYTES*2){child.kill();finish(failure(code));}
    });
    child.on('close',exitCode=>{
      if(done)return;
      const encoded=stdout.trim();stdout='';
      if(exitCode!==0||!encoded||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))return finish(failure(code));
      const result=Buffer.from(encoded,'base64');
      if(!result.length||result.length>MAX_CIPHERTEXT_BYTES)return finish(failure(code));
      finish(null,result);
    });
    child.stdin.end(input.toString('base64'));
  });
}

export const protectCurrentUser=input=>currentUserDpapi('Protect',input);
export const unprotectCurrentUser=input=>currentUserDpapi('Unprotect',input);

/**
 * Encrypted, per-Windows-user credentials. Construction does not read any file.
 * protect/unprotect: async (Buffer) => Buffer; both can be injected for tests.
 * fileSystem is an optional fs/promises-compatible test seam for I/O failures.
 * No default read/write occurs until load(), save() or clear() is called.
 */
export function createCredentialStore({filePath=path.join(PROJECT_ROOT,'.runtime','credentials.dpapi'),protect,unprotect,fileSystem=fs,validate=credentials}={}){
  if(typeof filePath!=='string'||!filePath||protect!==undefined&&typeof protect!=='function'||unprotect!==undefined&&typeof unprotect!=='function'||typeof validate!=='function')throw failure('CREDENTIALS_INVALID');
  const target=path.resolve(filePath),available=process.platform==='win32'||typeof protect==='function'&&typeof unprotect==='function';
  const encrypt=protect||protectCurrentUser,decrypt=unprotect||unprotectCurrentUser;
  let tail=Promise.resolve();
  function serial(operation){const result=tail.then(operation,operation);tail=result.catch(()=>{});return result;}
  function supported(){if(!available)throw failure('CREDENTIALS_UNSUPPORTED');}
  function validated(value){try{return validate(value);}catch{throw failure('CREDENTIALS_INVALID');}}

  async function readCiphertext(){
    let handle;
    try{
      handle=await fileSystem.open(target,'r');
      const stat=await handle.stat();if(!stat.isFile()||stat.size<1||stat.size>MAX_CIPHERTEXT_BYTES)throw failure('CREDENTIALS_INVALID');
      const buffer=Buffer.alloc(MAX_CIPHERTEXT_BYTES+1);let count=0;
      while(count<buffer.length){const {bytesRead}=await handle.read(buffer,count,buffer.length-count,null);if(!bytesRead)break;count+=bytesRead;}
      if(count<1||count>MAX_CIPHERTEXT_BYTES)throw failure('CREDENTIALS_INVALID');
      return buffer.subarray(0,count);
    }catch(error){if(error.code==='ENOENT')return null;if(error.code==='CREDENTIALS_INVALID')throw error;throw failure('CREDENTIALS_READ');}
    finally{await handle?.close().catch(()=>{});}
  }

  async function atomicWrite(ciphertext){
    const temporary=path.join(path.dirname(target),'.'+path.basename(target)+'.'+randomUUID()+'.tmp');let handle;
    try{
      await fileSystem.mkdir(path.dirname(target),{recursive:true,mode:0o700});
      handle=await fileSystem.open(temporary,'wx',0o600);
      await handle.writeFile(ciphertext);await handle.sync();await handle.close();handle=null;
      // Same-directory rename replaces only after the entire encrypted file is
      // durable. Never delete the previous file as a replacement fallback.
      await fileSystem.rename(temporary,target);
    }catch{throw failure('CREDENTIALS_WRITE');}
    finally{await handle?.close().catch(()=>{});await fileSystem.unlink(temporary).catch(()=>{});}
  }

  return Object.freeze({
    get available(){return available;},
    load(){return serial(async()=>{
      supported();const ciphertext=await readCiphertext();if(ciphertext===null)return null;
      let plaintext;
      try{plaintext=await decrypt(ciphertext);if(!Buffer.isBuffer(plaintext)||!plaintext.length||plaintext.length>MAX_CIPHERTEXT_BYTES)throw failure('CREDENTIALS_DECRYPT');}
      catch{throw failure('CREDENTIALS_DECRYPT');}
      try{let parsed;try{parsed=JSON.parse(plaintext.toString('utf8'));}catch{throw failure('CREDENTIALS_INVALID');}return validated(parsed);}
      finally{plaintext.fill(0);}
    });},
    async save(value){
      const snapshot=validated(value);
      return serial(async()=>{
        supported();const plaintext=Buffer.from(JSON.stringify(snapshot),'utf8');let ciphertext;
        try{const encrypted=await encrypt(plaintext);if(!Buffer.isBuffer(encrypted)||!encrypted.length||encrypted.length>MAX_CIPHERTEXT_BYTES)throw failure('CREDENTIALS_ENCRYPT');ciphertext=Buffer.from(encrypted);}
        catch{throw failure('CREDENTIALS_ENCRYPT');}
        finally{plaintext.fill(0);}
        await atomicWrite(ciphertext);return {saved:true};
      });
    },
    clear(){return serial(async()=>{
      try{await fileSystem.unlink(target);}catch(error){if(error.code!=='ENOENT')throw failure('CREDENTIALS_CLEAR');}
      return {cleared:true};
    });},
  });
}
