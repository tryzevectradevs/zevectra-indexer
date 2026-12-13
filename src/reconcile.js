// Replay a complete ordered ledger event history, not arbitrary partial ranges.
const hex32=x=>typeof x==='string'&&/^0x[0-9a-fA-F]{64}$/.test(x);
const number=x=>{if(typeof x!=='bigint'&&!(typeof x==='string'&&/^[0-9]+$/.test(x)))throw new Error('invalid integer');const n=BigInt(x);if(n<0n||n>=2n**256n)throw new Error('integer out of range');return n;};
export function replay(events){
 const pools=new Map(),reservations=new Map(),seen=new Set();let previous=null,identity=null,blockHash=null;
 for(const e of events){
  if(!Number.isSafeInteger(e.chainId)||!/^0x[0-9a-fA-F]{40}$/.test(e.ledger)||!hex32(e.blockHash)||!Number.isSafeInteger(e.logIndex)||e.logIndex<0)throw new Error('invalid event identity');
  const domain=e.chainId+':'+e.ledger.toLowerCase();if(identity&&identity!==domain)throw new Error('mixed ledger history');identity=domain;
  const block=number(e.blockNumber),key=e.chainId+':'+e.blockHash.toLowerCase()+':'+e.logIndex;
  if(seen.has(key))throw new Error('duplicate log');seen.add(key);
  if(previous&&(block<previous.block||(block===previous.block&&e.logIndex<=previous.index)))throw new Error('unordered events');
  if(previous&&block===previous.block&&blockHash!==e.blockHash.toLowerCase())throw new Error('conflicting block hashes');
  previous={block,index:e.logIndex};blockHash=e.blockHash.toLowerCase();
  const a=e.args;if(!a||typeof a!=='object')throw new Error('missing event arguments');
  if(e.event==='PoolCreated'){
   if(!hex32(a.poolId)||pools.has(a.poolId.toLowerCase()))throw new Error('invalid pool creation');
   const capacity=number(a.capacity);if(capacity===0n)throw new Error('zero capacity');
   pools.set(a.poolId.toLowerCase(),{capacity,locked:0n,consumed:0n});
  }else if(e.event==='Reserved'){
   if(!hex32(a.id)||!hex32(a.poolId)||reservations.has(a.id.toLowerCase()))throw new Error('invalid reservation');
   const p=pools.get(a.poolId.toLowerCase()),amount=number(a.amount);
   if(!p||amount===0n||p.locked+p.consumed+amount>p.capacity)throw new Error('capacity exceeded');
   p.locked+=amount;reservations.set(a.id.toLowerCase(),{poolId:a.poolId.toLowerCase(),amount,state:1});
  }else if(e.event==='Finalized'){
   const r=hex32(a.id)&&reservations.get(a.id.toLowerCase()),state=Number(a.state);
   if(!r||r.state!==1||![2,3,4].includes(state))throw new Error('invalid finalization');
   const p=pools.get(r.poolId);p.locked-=r.amount;if(state===3)p.consumed+=r.amount;r.state=state;
  }else throw new Error('unknown event');
 }
 return {identity,lastBlock:previous?.block??null,lastBlockHash:blockHash,pools:[...pools].map(([poolId,p])=>({poolId,...p,available:p.capacity-p.locked-p.consumed})),reservations:reservations.size};
}
export function comparePool(replayed,onchain){
 const p=replayed.pools.find(x=>x.poolId===onchain.poolId.toLowerCase());
 if(!p)throw new Error('pool not in replay');
 if(replayed.identity!==onchain.chainId+':'+onchain.ledger.toLowerCase()||replayed.lastBlock!==onchain.blockNumber||replayed.lastBlockHash!==onchain.blockHash.toLowerCase())throw new Error('comparison requires same ledger and last event block');
 const differences=['capacity','locked','consumed','available'].filter(k=>p[k]!==onchain[k]);
 return {match:differences.length===0,differences,backingVerified:false};
}
