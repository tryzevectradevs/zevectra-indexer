import {DatabaseSync} from 'node:sqlite';
import {json} from './index.js';
const hashPattern=/^0x[0-9a-fA-F]{64}$/;
const dec=x=>{if(typeof x!=='bigint'||x<0n)throw new Error('invalid block number');return String(x);};
export class CheckpointStore {
 #db; #identity;
 constructor(path,config){
  this.#identity=JSON.stringify({version:1,chainId:config.chainId,ledger:config.address.toLowerCase(),codeHash:config.codeHash.toLowerCase(),start:dec(config.start)});
  this.#db=new DatabaseSync(path);
  try{
   this.#db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS metadata (id INTEGER PRIMARY KEY CHECK(id=1), identity TEXT NOT NULL); CREATE TABLE IF NOT EXISTS windows (seq INTEGER PRIMARY KEY, first_block TEXT NOT NULL, last_block TEXT NOT NULL, last_hash TEXT NOT NULL); CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, window_seq INTEGER NOT NULL REFERENCES windows(seq) ON DELETE CASCADE, event_key TEXT NOT NULL UNIQUE, payload TEXT NOT NULL);');
   this.#db.prepare('INSERT OR IGNORE INTO metadata VALUES (1,?)').run(this.#identity);
   if(this.#db.prepare('SELECT identity FROM metadata WHERE id=1').get().identity!==this.#identity)throw new Error('database ledger identity mismatch');
  }catch(e){this.#db.close();throw e;}
 }
 latest(){
  const r=this.#db.prepare('SELECT seq,last_block,last_hash FROM windows ORDER BY seq DESC LIMIT 1').get();
  return r?{seq:r.seq,block:BigInt(r.last_block),hash:r.last_hash}:null;
 }
 append({from,to,hash,events,expected}){
  if(!hashPattern.test(hash)||to<from||to-from>=500n)throw new Error('invalid window');
  const identity=JSON.parse(this.#identity);
  this.#db.exec('BEGIN IMMEDIATE');
  try{
   const current=this.latest();
   if((current?.seq??null)!==(expected?.seq??null)||(current?.hash??null)!==(expected?.hash??null)||(current?.block??null)!==(expected?.block??null))throw new Error('checkpoint changed');
   if(from!==(current?current.block+1n:BigInt(identity.start)))throw new Error('noncontiguous window');
   const w=this.#db.prepare('INSERT INTO windows(first_block,last_block,last_hash) VALUES (?,?,?)').run(dec(from),dec(to),hash.toLowerCase());
   const insert=this.#db.prepare('INSERT INTO events(window_seq,event_key,payload) VALUES (?,?,?)');
   let prevBlock=-1n,prevIndex=-1;
   for(const e of events){
    const b=BigInt(e.blockNumber);
    if(e.chainId!==identity.chainId||e.ledger.toLowerCase()!==identity.ledger||b<from||b>to||!hashPattern.test(e.blockHash)||!Number.isSafeInteger(e.logIndex)||e.logIndex<0||b<prevBlock||(b===prevBlock&&e.logIndex<=prevIndex))throw new Error('invalid event in window');
    prevBlock=b;prevIndex=e.logIndex;
    insert.run(w.lastInsertRowid,e.chainId+':'+e.blockHash.toLowerCase()+':'+e.logIndex,json(e));
   }
   this.#db.exec('COMMIT');
  }catch(e){this.#db.exec('ROLLBACK');throw e;}
 }
 *events(){for(const row of this.#db.prepare('SELECT payload FROM events ORDER BY seq').iterate())yield JSON.parse(row.payload);}
 close(){this.#db.close();}
}
