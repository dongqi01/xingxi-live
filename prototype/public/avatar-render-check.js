/**
 * Rendering admission check for the bundled Three.js r180 renderer.
 * compile()/compileAsync() may finish even when a WebGL program failed to link.
 * Inspect every cached material variant before the caller replaces its actor.
 * This helper never attaches, hides, reparents or disposes a character.
 */
function failure(code,message){
  return Object.assign(new Error(message),{name:'AvatarRenderValidationError',code});
}
const contextLost=()=>failure('AVATAR_CONTEXT_LOST','WebGL 渲染上下文已丢失，请刷新页面后重试。');
const checkFailed=()=>failure('AVATAR_RENDER_CHECK_FAILED','角色的 GPU 渲染验证未能完成，已保留当前角色。');

export function validateAvatarRendering(renderer,group,camera,targetScene){
  let gl;
  try{gl=renderer?.getContext?.();}catch{throw checkFailed();}
  if(!gl||typeof gl.isContextLost!=='function'||typeof gl.getProgramParameter!=='function'||typeof gl.LINK_STATUS!=='number'
    ||typeof renderer?.compile!=='function'||typeof renderer?.properties?.get!=='function')throw checkFailed();
  function assertContext(){
    let lost;try{lost=gl.isContextLost();}catch{throw checkFailed();}
    if(lost)throw contextLost();
  }
  assertContext();
  let materials;
  try{materials=renderer.compile(group,camera,targetScene);}catch{
    assertContext();
    throw failure('AVATAR_SHADER_COMPILE_FAILED','角色着色器编译失败，已保留当前角色。请刷新后重试。');
  }
  assertContext();
  if(!(materials instanceof Set)||materials.size===0)throw failure('AVATAR_PROGRAM_MISSING','角色没有生成可用的渲染程序，已保留当前角色。');
  const programs=new Set();
  for(const material of materials){
    let cached;
    try{cached=renderer.properties.get(material)?.programs;}catch{throw checkFailed();}
    // r180 keeps front/back-side and other cached variants in this Map. Looking
    // only at currentProgram would miss a failed variant used on the next draw.
    if(!(cached instanceof Map)||cached.size===0)throw failure('AVATAR_PROGRAM_MISSING','角色材质没有生成可用的渲染程序，已保留当前角色。');
    for(const wrapper of cached.values()){
      if(!wrapper?.program)throw failure('AVATAR_PROGRAM_MISSING','角色材质的渲染程序不可用，已保留当前角色。');
      programs.add(wrapper.program);
    }
  }
  for(const program of programs){
    assertContext();
    let linked;
    try{linked=gl.getProgramParameter(program,gl.LINK_STATUS);}catch{
      assertContext();throw checkFailed();
    }
    assertContext();
    // Do not expose shader source or driver logs in user-facing errors.
    if(linked!==true)throw failure('AVATAR_SHADER_LINK_FAILED','角色着色器未通过 GPU 链接验证，已保留当前角色。请刷新后重试。');
  }
  assertContext();
  return Object.freeze({materialCount:materials.size,programCount:programs.size});
}
