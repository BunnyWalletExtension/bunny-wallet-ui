export function trustedPopup(sender:{id?:string;url?:string;tab?:unknown},extensionId:string):boolean {
    if(sender.id!==extensionId||!sender.url||sender.tab)return false;
    try{const u=new URL(sender.url);return u.protocol==='chrome-extension:'&&u.hostname===extensionId&&u.pathname==='/index.html';}catch{return false;}
}
