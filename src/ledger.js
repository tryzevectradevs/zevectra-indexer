import {createPublicClient,http,parseAbi,isAddress,getAddress,keccak256} from 'viem';
export const ELYSIUM_CHAIN_ID=99901;
export const ledgerAbi=parseAbi([
 'function pools(bytes32) view returns (uint256 capacity,uint256 locked,uint256 consumed,bool exists)',
 'function reservations(bytes32) view returns (bytes32 poolId,address requester,uint256 amount,uint64 expiresAt,uint8 state)',
 'function verify(bytes32) view returns (bool)',
 'function available(bytes32) view returns (uint256)'
]);
const hex32=v=>typeof v==='string'&&/^0x[0-9a-fA-F]{64}$/.test(v);
const states=['none','reserved','released','settled','expired'];
export function readerConfig(env){
 const u=new URL(env.RPC_URL||'');
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw new Error('invalid RPC URL');
 const chainId=Number(env.CHAIN_ID??ELYSIUM_CHAIN_ID);
 if(!Number.isSafeInteger(chainId)||chainId<=0)throw new Error('invalid chain ID');
 if(!isAddress(env.LEDGER_ADDRESS||''))throw new Error('invalid ledger address');
 if(!hex32(env.LEDGER_CODE_HASH))throw new Error('verified runtime bytecode hash required');
 const confirmations=Number(env.CONFIRMATIONS??20);
 if(!Number.isSafeInteger(confirmations)||confirmations<1)throw new Error('invalid confirmations');
 return {rpcUrl:u.href,chainId,address:getAddress(env.LEDGER_ADDRESS),codeHash:env.LEDGER_CODE_HASH.toLowerCase(),confirmations:BigInt(confirmations)};
}
export class LedgerReader{
 constructor(config,client=createPublicClient({transport:http(config.rpcUrl,{timeout:15000,retryCount:1})})){
  this.config=config;this.client=client;
 }
 async #context(requestedBlock){
  const c=this.config,p=this.client;
  if(await p.getChainId()!==c.chainId)throw new Error('RPC chain mismatch');
  const head=await p.getBlockNumber();if(head<c.confirmations)throw new Error('insufficient confirmed history');
  const confirmed=head-c.confirmations;
  const blockNumber=requestedBlock??confirmed;
  if(typeof blockNumber!=='bigint'||blockNumber<0n||blockNumber>confirmed)throw new Error('requested block is not sufficiently confirmed');
  const block=await p.getBlock({blockNumber});
  if(!block.hash)throw new Error('missing block hash');
  const code=await p.getBytecode({address:c.address,blockNumber});
  if(!code||keccak256(code).toLowerCase()!==c.codeHash)throw new Error('ledger runtime bytecode mismatch');
  return {chainId:c.chainId,ledger:c.address,blockNumber,blockHash:block.hash,timestamp:block.timestamp,mode:'onchain-read',backingVerified:false};
 }
 async #read(context,name,id){
  if(!hex32(id))throw new Error('expected bytes32 identifier');
  return this.client.readContract({address:context.ledger,abi:ledgerAbi,functionName:name,args:[id],blockNumber:context.blockNumber});
 }
 async #check(context){const b=await this.client.getBlock({blockNumber:context.blockNumber});if(b.hash!==context.blockHash)throw new Error('block changed during read');}
 async pool(id,{blockNumber}={}){
  const c=await this.#context(blockNumber);
  const [capacity,locked,consumed,exists]=await this.#read(c,'pools',id);
  if(!exists)throw new Error('unknown pool');
  const available=await this.#read(c,'available',id);
  if(available+locked+consumed!==capacity)throw new Error('pool accounting mismatch');
  await this.#check(c);
  return {...c,poolId:id,capacity,locked,consumed,available};
 }
 async reservation(id,{blockNumber}={}){
  const c=await this.#context(blockNumber);
  const [poolId,requester,amount,expiresAt,state]=await this.#read(c,'reservations',id);
  if(!states[state]||Number(state)===0)throw new Error('unknown reservation');
  const active=await this.#read(c,'verify',id);
  if(active!==(Number(state)===1&&c.timestamp<expiresAt))throw new Error('commitment verification mismatch');
  await this.#check(c);
  return {...c,id,poolId,requester,amount,expiresAt,state:states[state],active};
 }
}
