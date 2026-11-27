import {generateSalt,keyFromPassword,encryptWithKey,decryptWithKey} from '@metamask/browser-passworder';
import type {EncryptionKey,EncryptionResult} from '@metamask/browser-passworder';
import {Keypair} from '@solana/web3.js';
import {derivePath} from 'ed25519-hd-key';
import * as bip39 from 'bip39';
import {decryptSeed} from '../functions/mnemonic';
import {verifyPassword} from '../functions/password';

export interface VaultStorage {
    get(keys:string[]):Promise<Record<string,unknown>>;
    set(values:Record<string,unknown>):Promise<void>;
    remove(keys:string[]):Promise<void>;
    clear():Promise<void>;
}
export type PublicWallet={id:string;name:string;publicKey:string};
type SecretWallet=PublicWallet & {mnemonic:string};
type Payload={version:1;wallets:SecretWallet[]};
type Envelope={version:1;payload:string};
export const SESSION_MS=5*60*1000;
const KDF={algorithm:'PBKDF2' as const,params:{iterations:900_000}};
const byteArray=(v:unknown,n?:number):v is number[]=>Array.isArray(v)&&(!n||v.length===n)&&v.every(x=>Number.isInteger(x)&&x>=0&&x<=255);
// web3.js returns a COPY from secretKey. Own the byte array used by signing so
// cleanup clears the retained key material, not an unrelated getter copy.
class ScopedKeypair extends Keypair {
    private material:Uint8Array;
    constructor(publicKey:Uint8Array,secretKey:Uint8Array){super({publicKey,secretKey});this.material=secretKey;}
    override get secretKey():Uint8Array{return this.material;}
}
export function deriveSigner(mnemonic:string):Keypair {
    const seed=bip39.mnemonicToSeedSync(mnemonic);
    try { const child=derivePath("m/44'/501'/0'/0'",seed.toString('hex')).key;try{const derived=Keypair.fromSeed(child);return new ScopedKeypair(derived.publicKey.toBytes(),derived.secretKey);}finally{child.fill(0);} }
    finally {seed.fill(0);}
}
function validatePayload(value:unknown):Payload {
    const p=value as Payload;
    if(!p||p.version!==1||!Array.isArray(p.wallets)||p.wallets.length>100)throw Error('Invalid vault data');
    const ids=new Set<string>();
    for(const w of p.wallets){
        if(!w||typeof w.id!=='string'||ids.has(w.id)||typeof w.name!=='string'||w.name.length>100||typeof w.mnemonic!=='string'||!bip39.validateMnemonic(w.mnemonic))throw Error('Invalid vault wallet');
        const signer=deriveSigner(w.mnemonic);try{if(signer.publicKey.toBase58()!==w.publicKey)throw Error('Vault address mismatch');}finally{signer.secretKey.fill(0);}ids.add(w.id);
    }
    return p;
}
function parseEnvelope(value:unknown):{envelope:Envelope;encrypted:EncryptionResult;salt:string} {
    const e=value as Envelope;
    if(!e||e.version!==1||typeof e.payload!=='string'||e.payload.length>500000)throw Error('Unsupported or damaged vault');
    const encrypted=JSON.parse(e.payload) as EncryptionResult;
    if(typeof encrypted.salt!=='string'||encrypted.salt.length>128||!encrypted.salt||typeof encrypted.iv!=='string'||typeof encrypted.data!=='string'||encrypted.keyMetadata?.algorithm!=='PBKDF2'||encrypted.keyMetadata.params.iterations!==KDF.params.iterations)throw Error('Unsupported vault encryption');
    return {envelope:e,encrypted,salt:encrypted.salt};
}
function publicWallets(wallets:SecretWallet[]):PublicWallet[]{return wallets.map(({id,name,publicKey})=>({id,name,publicKey}));}
export class VaultService {
    private key:EncryptionKey|null=null;
    private salt='';
    private wallets:SecretWallet[]=[];
    private expiresAt=0;
    private epoch=0;
    private timer:ReturnType<typeof setTimeout>|undefined;
    constructor(privateStorage:VaultStorage, clock:()=>number=Date.now, onLock:()=>void=()=>{}) {this.storage=privateStorage;this.clock=clock;this.onLock=onLock;}
    private storage:VaultStorage;
    private clock:()=>number;
    private onLock:()=>void;
    async initialize(){await this.storage.remove(['password','timeLogIn']);}
    lock(){this.epoch++;this.key=null;this.salt='';this.wallets=[];this.expiresAt=0;clearTimeout(this.timer);this.onLock();}
    private unlocked(){if(this.key&&this.clock()>=this.expiresAt)this.lock();return this.key!==null;}
    private requireSession(){if(!this.unlocked())throw Error('Wallet locked. Unlock to continue.');}
    private touch(){this.expiresAt=this.clock()+SESSION_MS;clearTimeout(this.timer);this.timer=setTimeout(()=>this.lock(),SESSION_MS);}
    private checkEpoch(epoch:number){if(this.epoch!==epoch)throw Error('Wallet locked during operation. Please unlock again.');}
    async status(){
        const data=await this.storage.get(['vault','hashPassword','saltPassword','wallets','indexWallet']);
        let credentialState:'new'|'ready'|'damaged'='new';
        if(data.vault!==undefined){try{parseEnvelope(data.vault);credentialState='ready';}catch{credentialState='damaged';}}
        else if(data.hashPassword!==undefined||data.saltPassword!==undefined){credentialState=typeof data.hashPassword==='string'&&/^[a-f0-9]{64}$/i.test(data.hashPassword)&&byteArray(data.saltPassword,16)?'ready':'damaged';}
        else if(Array.isArray(data.wallets)&&data.wallets.length)credentialState='damaged';
        const unlocked=this.unlocked();
        const wallets=unlocked?publicWallets(this.wallets):[];
        const saved=Number.isInteger(data.indexWallet)?Number(data.indexWallet):0;
        return {credentialState,unlocked,wallets,indexWallet:wallets.length?Math.max(0,Math.min(saved,wallets.length-1)):-1,expiresAt:unlocked?this.expiresAt:0};
    }
    private async writeVerified(payload:Payload,key:EncryptionKey,salt:string,epoch:number){
        const encrypted={...await encryptWithKey(key,payload),salt};
        const envelope:Envelope={version:1,payload:JSON.stringify(encrypted)};
        const decoded=validatePayload(await decryptWithKey(key,encrypted));
        if(JSON.stringify(decoded)!==JSON.stringify(payload))throw Error('Vault verification failed');
        this.checkEpoch(epoch);
        try {
        await this.storage.set({vault:envelope});
        const readback=await this.storage.get(['vault']);
        // Extension storage may reorder object properties. Verify the stored
        // fields, not JSON property insertion order; ciphertext stays exact.
        const stored=readback.vault as Envelope|undefined;
        if(!stored||stored.version!==envelope.version||stored.payload!==envelope.payload)throw Error('Vault storage verification failed');
        validatePayload(await decryptWithKey(key,parseEnvelope(readback.vault).encrypted));
        this.checkEpoch(epoch);
        } catch(e) { this.lock();throw e; }
    }
    private async metadata(){try{await this.storage.set({wallets:publicWallets(this.wallets)});await this.storage.remove(['password','timeLogIn','hashPassword','saltPassword']);}catch(e){this.lock();throw e;}}
    async create(password:string,confirmation:string){
        if(typeof password!=='string'||password.length<8||password.length>1024)throw Error('Use 8–1024 characters.');
        if(password!==confirmation)throw Error('The passwords do not match.');
        if((await this.status()).credentialState!=='new')throw Error('An account already exists or needs recovery.');
        const epoch=this.epoch,salt=generateSalt();const key=await keyFromPassword(password,salt,false,KDF);
        await this.writeVerified({version:1,wallets:[]},key,salt,epoch);
        await this.storage.set({wallets:[],indexWallet:-1});
        await this.storage.remove(['password','timeLogIn']);
        return this.status();
    }
    async unlock(password:string){
        this.lock();const epoch=this.epoch;
        if(typeof password!=='string'||!password||password.length>1024)throw Error('Enter your password to continue.');
        const data=await this.storage.get(['vault','wallets','hashPassword','saltPassword']);
        let payload:Payload,key:EncryptionKey,salt:string;
        if(data.vault!==undefined){
            const parsed=parseEnvelope(data.vault);salt=parsed.salt;
            key=await keyFromPassword(password,salt,false,KDF);
            try{payload=validatePayload(await decryptWithKey(key,parsed.encrypted));}catch{throw Error('Incorrect password or damaged vault. Your data has been kept.');}
        }else{
            if(typeof data.hashPassword!=='string'||!byteArray(data.saltPassword,16)||!await verifyPassword(password,data.hashPassword,data.saltPassword))throw Error('Incorrect password or incomplete legacy credentials. Your wallets have been kept.');
            if(data.wallets!==undefined&&!Array.isArray(data.wallets))throw Error('Damaged legacy wallet data');
            const legacy=(data.wallets||[]) as {name:string;mnemonic:{encrypted:number[];salt:number[];iv:number[]}}[];
            const wallets:SecretWallet[]=[];
            if(legacy.length>100)throw Error('Too many wallets');
            for(const w of legacy){
                if(!w||typeof w.name!=='string'||!w.mnemonic||!byteArray(w.mnemonic.encrypted)||!byteArray(w.mnemonic.salt,16)||!byteArray(w.mnemonic.iv,12))throw Error('Damaged legacy wallet. No data was overwritten.');
                const mnemonic=await decryptSeed(w.mnemonic.encrypted,w.mnemonic.salt,w.mnemonic.iv,password);
                if(!bip39.validateMnemonic(mnemonic))throw Error('Invalid legacy recovery phrase. No data was overwritten.');
                const signer=deriveSigner(mnemonic);try{wallets.push({id:crypto.randomUUID(),name:w.name,publicKey:signer.publicKey.toBase58(),mnemonic});}finally{signer.secretKey.fill(0);}
            }
            payload=validatePayload({version:1,wallets});salt=generateSalt();key=await keyFromPassword(password,salt,false,KDF);
            await this.writeVerified(payload,key,salt,epoch);
        }
        this.checkEpoch(epoch);this.key=key;this.salt=salt;this.wallets=payload.wallets;
        try{await this.metadata();this.checkEpoch(epoch);this.touch();return await this.status();}catch(e){this.lock();throw e;}
    }
    async addWallet(name:string,mnemonic:string){
        this.requireSession();const epoch=this.epoch;
        if(typeof name!=='string'||!name.trim()||name.trim().length>100||typeof mnemonic!=='string')throw Error('Enter a wallet name (up to 100 characters).');
        mnemonic=mnemonic.trim().split(/\s+/).join(' ');
        if(!bip39.validateMnemonic(mnemonic))throw Error('Invalid recovery phrase');
        if(this.wallets.length>=100)throw Error('Wallet limit reached');
        const signer=deriveSigner(mnemonic);let publicKey:string;try{publicKey=signer.publicKey.toBase58();}finally{signer.secretKey.fill(0);}
        if(this.wallets.some(w=>w.publicKey===publicKey))throw Error('This wallet is already imported');
        const next=[...this.wallets,{id:crypto.randomUUID(),name:name.trim(),publicKey,mnemonic}];
        await this.writeVerified({version:1,wallets:next},this.key!,this.salt,epoch);
        this.checkEpoch(epoch);this.wallets=next;await this.metadata();await this.storage.set({indexWallet:next.length-1});this.touch();return this.status();
    }
    async removeWallet(id:string){
        this.requireSession();const epoch=this.epoch;
        if(!this.wallets.some(w=>w.id===id))throw Error('Wallet not found');
        const next=this.wallets.filter(w=>w.id!==id);
        await this.writeVerified({version:1,wallets:next},this.key!,this.salt,epoch);
        this.checkEpoch(epoch);this.wallets=next;await this.metadata();await this.storage.set({indexWallet:next.length?0:-1});this.touch();return this.status();
    }
    async reset(confirmation:string){
        if(confirmation!=='RESET BUNNY WALLET')throw Error('Reset confirmation required');
        this.lock();await this.storage.clear();
        return this.status();
    }
    async selectWallet(id:string){this.requireSession();const index=this.wallets.findIndex(w=>w.id===id);if(index<0)throw Error('Wallet not found');await this.storage.set({indexWallet:index});this.touch();return this.status();}
    async withSigner<T>(id:string,fn:(key:Keypair,assertSession:()=>void)=>Promise<T>):Promise<T>{
        this.requireSession();const epoch=this.epoch;const wallet=this.wallets.find(w=>w.id===id);if(!wallet)throw Error('Wallet not found');this.touch();
        const signer=deriveSigner(wallet.mnemonic);const assertSession=()=>{this.requireSession();this.checkEpoch(epoch);};
        try{return await fn(signer,assertSession);}finally{signer.secretKey.fill(0);}
    }
}
