import {createPublicClient,http,keccak256} from 'viem';
import {readerConfig} from './ledger.js';
import {abi} from './index.js';
export function syncConfig(env){
 const c=readerConfig(env);
 if(!/^[0-9]+$/.test(env.FROM_BLOCK||''))throw new Error('deployment block required');
 if(!env.INDEX_DB)throw new Error('INDEX_DB required');
 return {...c,start:BigInt(env.FROM_BLOCK),dbPath:env.INDEX_DB};
}
export async function syncOnce(c,store,client=createPublicClient({transport:http(c.rpcUrl,{timeout:15000,retryCount:1})}),{maxWindows=4}={}){
 if(!Number.isInteger(maxWindows)||maxWindows<1||maxWindows>20)throw new Error('invalid window limit');
 if(await client.getChainId()!==c.chainId)throw new Error('RPC chain mismatch');
 const head=await client.getBlockNumber();
 if(head<c.confirmations)throw new Error('insufficient confirmed history');
 const target=head-c.confirmations;
 const readHash=async blockNumber=>{const b=await client.getBlock({blockNumber});if(!/^0x[0-9a-fA-F]{64}$/.test(b.hash||''))throw new Error('invalid block hash');return b.hash.toLowerCase();};
 const validateCode=async blockNumber=>{const code=await client.getBytecode({address:c.address,blockNumber});if(!code||keccak256(code).toLowerCase()!==c.codeHash)throw new Error('ledger runtime bytecode mismatch');};
 let checkpoint=store.latest(),written=0,eventsWritten=0;
 if(checkpoint&&(checkpoint.block>target||await readHash(checkpoint.block)!==checkpoint.hash))throw new Error('checkpoint fork detected; stop and rebuild from verified deployment block');
 let from=checkpoint?checkpoint.block+1n:c.start;
 while(from<=target&&written<maxWindows){
  const to=from+499n<target?from+499n:target;
  if(checkpoint&&await readHash(checkpoint.block)!==checkpoint.hash)throw new Error('checkpoint fork detected');
  const hash=await readHash(to);await validateCode(to);
  const logs=await client.getLogs({address:c.address,events:abi,fromBlock:from,toBlock:to,strict:true});
  logs.sort((a,b)=>a.blockNumber===b.blockNumber?a.logIndex-b.logIndex:a.blockNumber<b.blockNumber?-1:1);
  const events=[],hashes=new Map();
  for(const log of logs){
   if(log.removed||log.blockNumber==null||log.logIndex==null||!log.transactionHash||!log.blockHash||log.address?.toLowerCase()!==c.address.toLowerCase()||log.blockNumber<from||log.blockNumber>to)throw new Error('invalid or removed RPC log');
   if(!hashes.has(log.blockNumber))hashes.set(log.blockNumber,await readHash(log.blockNumber));
   if(hashes.get(log.blockNumber)!==log.blockHash.toLowerCase())throw new Error('log block hash mismatch');
   events.push({chainId:c.chainId,ledger:c.address,event:log.eventName,args:log.args,blockNumber:log.blockNumber,blockHash:log.blockHash,transactionHash:log.transactionHash,logIndex:log.logIndex});
  }
  if(await readHash(to)!==hash||(checkpoint&&await readHash(checkpoint.block)!==checkpoint.hash))throw new Error('chain changed during scan');
  store.append({from,to,hash,events,expected:checkpoint});checkpoint=store.latest();from=to+1n;written++;eventsWritten+=events.length;
 }
 return {mode:'onchain-index',checkpoint,windows:written,events:eventsWritten,target,backingVerified:false};
}
