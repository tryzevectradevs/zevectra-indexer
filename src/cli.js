import {config,scan,json} from './index.js';
try{for await(const event of scan(config(process.env)))console.log(json(event));}catch(e){console.error('Indexer failed: '+(e instanceof Error?e.message:'unknown error'));process.exitCode=1;}
