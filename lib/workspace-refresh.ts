/** A slower, older response must never replace state loaded after a newer save. */
export function createWorkspaceRefresh<T>(read:()=>Promise<T>,accept:(value:T)=>void,reject:(error:unknown)=>void){
 let latest=0,pending=false;
 return async(background=false)=>{
  if(background&&pending)return false;
  const request=++latest;pending=true;
  try{const value=await read();if(request===latest){accept(value);return true;}}
  catch(error){if(request===latest)reject(error);}
  finally{if(request===latest)pending=false;}
  return false;
 };
}
