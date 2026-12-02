export function recoveryOptions(env:Record<string,string|undefined>): {resetOrigin?:string;sendResetEmail?:(to:string,link:string)=>Promise<void>};
