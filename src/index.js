import {createPublicClient,http,parseAbi,isAddress,getAddress} from 'viem';
export const abi=parseAbi(['event PoolCreated(bytes32 indexed poolId,uint256 capacity)','event Reserved(bytes32 indexed id,bytes32 indexed poolId,address indexed requester,uint256 amount,uint64 expiresAt)','event Finalized(bytes32 indexed id,uint8 state)']);
export function config(env){
 const url=new URL(env.RPC_URL||'');if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('invalid RPC URL');
 const chainId=Number(env.CHAIN_ID);if(!Number.isSafeInteger(chainId)||chainId<1)throw new Error('invalid chain id');
 if(!isAddress(env.LEDGER_ADDRESS||''))throw new Error('invalid ledger address');
 const integer=(v)=>{if(!/^[0-9]+$/.test(v||''))throw new Error('invalid block number');return BigInt(v);};
 const from=integer(env.FROM_BLOCK),to=integer(env.TO_BLOCK),confirmations=integer(env.CONFIRMATIONS??'20');
 if(to<from||to-from>=10000n||confirmations<1n)throw new Error('invalid block range or confirmations');
 return {rpcUrl:url.href,chainId,address:getAddress(env.LEDGER_ADDRESS),from,to,confirmations};
}
export async function* scan(c,client=createPublicClient({transport:http(c.rpcUrl,{timeout:15000,retryCount:2})})){
 if(await client.getChainId()!==c.chainId)throw new Error('RPC chain ID mismatch');
 const head=await client.getBlockNumber();if(head<c.confirmations||c.to>head-c.confirmations)throw new Error('range not sufficiently confirmed');
 const code=await client.getBytecode({address:c.address,blockNumber:c.to});if(!code||code==='0x')throw new Error('no contract bytecode');
 for(let start=c.from;start<=c.to;start+=500n){
  const end=start+499n<c.to?start+499n:c.to;
  const logs=await client.getLogs({address:c.address,events:abi,fromBlock:start,toBlock:end,strict:true});
  logs.sort((a,b)=>a.blockNumber===b.blockNumber?a.logIndex-b.logIndex:a.blockNumber<b.blockNumber?-1:1);
  for(const log of logs){if(log.removed||log.blockNumber==null||log.logIndex==null||!log.transactionHash||!log.blockHash)continue;
   yield {chainId:c.chainId,ledger:c.address,event:log.eventName,args:log.args,blockNumber:log.blockNumber,blockHash:log.blockHash,transactionHash:log.transactionHash,logIndex:log.logIndex,key:c.chainId+':'+log.blockHash+':'+log.logIndex};
  }
 }
}
export const json=value=>JSON.stringify(value,(_,v)=>typeof v==='bigint'?String(v):v);
