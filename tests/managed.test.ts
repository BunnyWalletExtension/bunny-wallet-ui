import assert from 'node:assert/strict';
import {authorizeManaged,validateManagedRequest} from '../src/security/managed';
assert.throws(()=>validateManagedRequest({action:'register'}),/confirm/);
assert.throws(()=>validateManagedRequest({action:'register',confirmed:true,policy:{maxAmount:'10'}}),/no custom limits/);
assert.equal(validateManagedRequest({action:'register',confirmed:true,walletId:'selected'}),'register');
const calls:string[]=[];const owner='test-owner';
function adapter(tamper=false){return async(route:string,body?:any)=>{
 calls.push(route);
 if(route==='config')return {agent:'bot',programId:'program',network:'local-surfpool'};
 if(route==='challenge'){
  assert.deepEqual(body.policy,{mode:'full'});
  const c={id:'single-use',owner,action:'register',policy:tamper?{mode:'full',maxAmount:'1'}:{mode:'full'},agent:'bot',programId:'program',network:'local-surfpool',expiresAt:Date.now()+120000};
  return {...c,message:'BunnyWallet managed smart wallet authorization\n'+JSON.stringify(c)};
 }
 assert.equal(body.signature,'owner-proof');return {active:true,policy:{mode:'full'}};
};}
const result=await authorizeManaged({owner,action:'register',api:adapter(),execute:async kind=>{calls.push(kind);},sign:async()=>{calls.push('sign');return 'owner-proof';}});
assert.equal(result.active,true);assert.deepEqual(calls,['config','challenge','delegate','sign','approve']);
await assert.rejects(()=>authorizeManaged({owner,action:'register',api:adapter(true),execute:async()=>{throw Error('must not execute');},sign:async()=>{throw Error('must not sign');}}),/changed full-balance/);
console.log('PASS full Pro authorization: no configurable limits, owner confirmation, signed scope and tamper rejection');
