import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {keccak256} from 'viem';import {CheckpointStore} from '../src/checkpoint.js';import {syncOnce} from '../src/sync.js';
const address='0x'+'12'.repeat(20),h=n=>'0x'+n.toString(16).padStart(64,'0');
const config={address,chainId:99901,codeHash:keccak256('0x1234'),start:1n,confirmations:20n};
const mock={getChainId:async()=>99901,getBlockNumber:async()=>1020n,getBlock:async({blockNumber})=>({hash:h(blockNumber)}),getBytecode:async()=>'0x1234',getLogs:async()=>[]};
test('durable windows, resume and fork detection',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'zv-index-')),path=join(dir,'test.db');let s=new CheckpointStore(path,config);t.after(()=>{s?.close();rmSync(dir,{recursive:true,force:true});});
 await syncOnce(config,s,mock,{maxWindows:1});assert.equal(s.latest().block,500n);s.close();s=new CheckpointStore(path,config);
 await syncOnce(config,s,mock);assert.equal(s.latest().block,1000n);assert.equal((await syncOnce(config,s,mock)).windows,0);
 await assert.rejects(syncOnce(config,s,{...mock,getBlock:async()=>({hash:h(9999n)})}),/fork/);
 assert.equal(s.latest().block,1000n);assert.throws(()=>new CheckpointStore(path,{...config,chainId:1}),/identity/);
});
test('atomic event append rejects duplicate and invalid event',()=>{const s=new CheckpointStore(':memory:',config);try{const event={chainId:99901,ledger:address,blockNumber:1n,blockHash:h(1n),logIndex:0,event:'PoolCreated',args:{capacity:10n}};assert.throws(()=>s.append({from:1n,to:2n,hash:h(2n),events:[event,event],expected:null}));assert.equal(s.latest(),null);s.append({from:1n,to:2n,hash:h(2n),events:[event],expected:null});assert.equal([...s.events()][0].args.capacity,'10');assert.equal(s.latest().block,2n);}finally{s.close();}});
