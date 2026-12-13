import {readFileSync,statSync} from 'node:fs';
import {LedgerReader,readerConfig} from './ledger.js';
import {replay,comparePool} from './reconcile.js';
import {json} from './index.js';
try{
 const [file,poolId]=process.argv.slice(2);
 if(!file||!/^0x[0-9a-fA-F]{64}$/.test(poolId||''))throw new Error('usage: npm run reconcile -- history.ndjson 0xPOOL_ID');
 if(statSync(file).size>32*1024*1024)throw new Error('history file exceeds 32 MiB');
 const events=readFileSync(file,'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
 const data=replay(events);if(data.lastBlock===null)throw new Error('empty history');
 const reader=new LedgerReader(readerConfig(process.env));
 const onchain=await reader.pool(poolId,{blockNumber:data.lastBlock});
 const result=comparePool(data,onchain);
 console.log(json({mode:'onchain-reconciliation',poolId,blockNumber:onchain.blockNumber,blockHash:onchain.blockHash,...result,historyCompletenessVerified:false}));
 if(!result.match)process.exitCode=2;
}catch(e){console.error('Reconciliation failed: '+e.message);process.exitCode=1;}
