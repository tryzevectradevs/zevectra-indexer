import {CheckpointStore} from './checkpoint.js';
import {syncConfig,syncOnce} from './sync.js';
import {json} from './index.js';
let store;
try{const c=syncConfig(process.env);store=new CheckpointStore(c.dbPath,c);if(process.argv[2]==='export'){for(const event of store.events())console.log(json(event));}else{console.log(json(await syncOnce(c,store)));}}catch(e){console.error('Indexer stopped: '+e.message);process.exitCode=1;}finally{store?.close();}
