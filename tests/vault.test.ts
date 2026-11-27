import assert from 'node:assert/strict';
import {VaultService,SESSION_MS,deriveSigner} from '../src/security/vault';
import {trustedPopup} from '../src/security/sender';
import {hashPassword} from '../src/functions/password';
import {encryptSeed} from '../src/functions/mnemonic';
import {generateMnemonic} from 'bip39';

const password='local-test-password-2026';
const mnemonic=generateMnemonic();
const publicKey=deriveSigner(mnemonic).publicKey.toBase58();
let passed=0;
async function check(name:string,run:()=>Promise<void>|void){await run();passed++;console.log(`PASS ${name}`);}
function memory(initial:Record<string,unknown>={}){
    const data=structuredClone(initial);let failReadback=false,failWrites=false;let reorderReadback=false;
    return {data,get reorderReadback(){return reorderReadback;},set reorderReadback(v){reorderReadback=v;},get failReadback(){return failReadback;},set failReadback(v){failReadback=v;},get failWrites(){return failWrites;},set failWrites(v){failWrites=v;},
        async get(keys:string[]){const out:Record<string,unknown>={};for(const k of keys)if(k in data)out[k]=structuredClone(data[k]);if(reorderReadback&&out.vault){const e=out.vault as any;out.vault={payload:e.payload,version:e.version};}if(failReadback&&'vault' in out)out.vault={version:1,payload:'corrupted'};return out;},
        async set(values:Record<string,unknown>){if(failWrites)throw Error('storage failed');Object.assign(data,structuredClone(values));},
        async remove(keys:string[]){keys.forEach(k=>delete data[k]);},async clear(){Object.keys(data).forEach(k=>delete data[k]);}
    };
}
await check('only the extension popup may access vault RPC',()=>{
    assert(trustedPopup({id:'abc',url:'chrome-extension://abc/index.html'},'abc'));
    for(const sender of [{id:'abc',url:'https://evil.test'},{id:'other',url:'chrome-extension://abc/index.html'},{id:'abc',url:'chrome-extension://abc/content.js'},{id:'abc',url:'chrome-extension://abc/index.html',tab:{}},{}])assert(!trustedPopup(sender,'abc'));
});
await check('storage may reorder envelope properties without corrupting the vault',async()=>{
    const reordered=memory();reordered.reorderReadback=true;
    const vault=new VaultService(reordered);
    await vault.create(password,password);
    assert.equal((await vault.unlock(password)).unlocked,true);
    await vault.addWallet('Reordered storage',mnemonic);
    vault.lock();
    assert.equal((await vault.unlock(password)).wallets[0].publicKey,publicKey);
    vault.lock();
});
const storage=memory();let now=100;
const service=new VaultService(storage,()=>now);
await check('new account writes authenticated ciphertext and remains locked',async()=>{
    await service.create(password,password);assert.equal((await service.status()).unlocked,false);
    assert(!JSON.stringify(storage.data).includes(password));assert.equal((storage.data.vault as any).version,1);
});
await check('wrong password never opens vault',async()=>{
    await assert.rejects(()=>service.unlock('incorrect'),/Incorrect password/);assert.equal((await service.status()).unlocked,false);
});
await service.unlock(password);
await check('import stores only public metadata outside encrypted vault',async()=>{
    const status=await service.addWallet('Local test',mnemonic);assert.equal(status.wallets[0].publicKey,publicKey);
    assert.deepEqual(Object.keys(status.wallets[0]).sort(),['id','name','publicKey']);
    assert(!JSON.stringify(storage.data).includes(mnemonic));assert(!JSON.stringify(storage.data).includes(password));
    assert(!JSON.stringify(status).includes(mnemonic));
});
const id=(await service.status()).wallets[0].id;
await check('signer exists only inside the scoped callback and is cleared afterward',async()=>{
    let secret:Uint8Array|undefined;
    await service.withSigner(id,async signer=>{assert.equal(signer.publicKey.toBase58(),publicKey);secret=signer.secretKey;});
    assert(secret?.every(x=>x===0));
});
await check('lock cancels an in-flight signing operation',async()=>{
    await assert.rejects(()=>service.withSigner(id,async(_signer,assertSession)=>{service.lock();assertSession();}),/locked/);
});
await service.unlock(password);
await check('expiry locks even if the timer has not fired',async()=>{
    now+=SESSION_MS+1;assert.equal((await service.status()).unlocked,false);
    await assert.rejects(()=>service.withSigner(id,async()=>null),/locked/);
});
await check('worker restart starts locked and can restore the same wallet',async()=>{
    const restarted=new VaultService(storage);assert.equal((await restarted.status()).unlocked,false);
    const state=await restarted.unlock(password);assert.equal(state.wallets[0].publicKey,publicKey);restarted.lock();
});
await check('tampered ciphertext cannot unlock',async()=>{
    const copy=memory(storage.data);const e=copy.data.vault as any;const payload=JSON.parse(e.payload);payload.data=(payload.data[0]==='A'?'B':'A')+payload.data.slice(1);e.payload=JSON.stringify(payload);
    const damaged=new VaultService(copy);await assert.rejects(()=>damaged.unlock(password),/Incorrect password/);assert.equal((await damaged.status()).unlocked,false);
});
await check('legacy migration verifies all wallets before replacing legacy data',async()=>{
    const hash=await hashPassword(password);const encrypted=await encryptSeed(mnemonic,password);
    const legacy=memory({hashPassword:hash.hash,saltPassword:hash.salt,password,timeLogIn:'old',wallets:[{name:'Legacy',mnemonic:encrypted}],indexWallet:0});
    const migrator=new VaultService(legacy);await migrator.initialize();assert(!('password' in legacy.data));assert(!('timeLogIn' in legacy.data));
    const status=await migrator.unlock(password);assert.equal(status.wallets[0].publicKey,publicKey);
    assert(!('hashPassword' in legacy.data));assert(!JSON.stringify(legacy.data).includes(mnemonic));
    assert.deepEqual(Object.keys((legacy.data.wallets as any[])[0]).sort(),['id','name','publicKey']);migrator.lock();
});
await check('damaged legacy wallet leaves all original ciphertext and verifier intact',async()=>{
    const hash=await hashPassword(password);const legacy=memory({hashPassword:hash.hash,saltPassword:hash.salt,wallets:[{name:'Broken',mnemonic:{encrypted:[1,2],salt:Array(16).fill(0),iv:Array(12).fill(0)}}]});
    const before=structuredClone(legacy.data);const migrator=new VaultService(legacy);
    await assert.rejects(()=>migrator.unlock(password));assert.deepEqual(legacy.data,before);assert(!('vault' in legacy.data));
});
await check('failed vault readback retains legacy recovery material',async()=>{
    const hash=await hashPassword(password);const legacy=memory({hashPassword:hash.hash,saltPassword:hash.salt,wallets:[{name:'Legacy',mnemonic:await encryptSeed(mnemonic,password)}]});
    const original=structuredClone(legacy.data.wallets);const migrator=new VaultService(legacy);legacy.failReadback=true;
    await assert.rejects(()=>migrator.unlock(password),/verification/);assert.deepEqual(legacy.data.wallets,original);assert.equal(legacy.data.hashPassword,hash.hash);
    legacy.failReadback=false;assert.equal((await migrator.unlock(password)).wallets[0].publicKey,publicKey);migrator.lock();
});
await check('failed storage write locks the session instead of continuing with stale data',async()=>{
    await service.unlock(password);storage.failWrites=true;
    await assert.rejects(()=>service.removeWallet(id),/storage failed/);storage.failWrites=false;
    assert.equal((await service.status()).unlocked,false);assert.equal((await service.unlock(password)).wallets[0].publicKey,publicKey);
});
await check('manual lock during asynchronous unlock cannot reopen a session',async()=>{
    const pending=service.unlock(password);service.lock();
    await assert.rejects(()=>pending,/locked during operation/);assert.equal((await service.status()).unlocked,false);
    await service.unlock(password);
});
await check('removal is committed to vault and cannot reappear after unlock',async()=>{
    await service.removeWallet(id);service.lock();assert.equal((await service.unlock(password)).wallets.length,0);service.lock();
});
await check('reset requires explicit acknowledgement and returns first-run state',async()=>{
    await assert.rejects(()=>service.reset(''),/confirmation/);assert('vault' in storage.data);
    storage.data.preference='old';
    const state=await service.reset('RESET BUNNY WALLET');assert.equal(state.credentialState,'new');assert.equal(state.unlocked,false);assert.deepEqual(storage.data,{});
});
console.log(`${passed} vault checks passed`);
