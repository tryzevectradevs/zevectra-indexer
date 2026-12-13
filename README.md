# Zevectra Indexer

Read-only EVM event scanner for the CapacityLedger prototype. Supports configured RPC, expected chain ID, ledger address, start and end blocks, and confirmation depth. No deployed contract address or trusted RPC is assumed. No private key is needed.

Node 22+: npm install; npm test. Supply RPC_URL, CHAIN_ID, LEDGER_ADDRESS, FROM_BLOCK and TO_BLOCK, optionally CONFIRMATIONS (default 20), then npm start. Outputs NDJSON to stdout; errors to stderr. Scan ranges are limited to 10000 blocks and paged into 500-block windows. Use a trusted RPC and verify the contract bytecode and deployment before interpreting events. Events represent operator-declared capacity, not proof of custody. Confirmation depth is a heuristic, not finality proof; this scanner does not persist cursors or handle deep reorgs.

## Confirmed-block ledger reads

Set RPC_URL, CHAIN_ID (99901 for Kinetiq Elysium), LEDGER_ADDRESS, LEDGER_CODE_HASH and CONFIRMATIONS in the process environment. The example env file is a reference; export values or load them explicitly. LEDGER_CODE_HASH must be the independently verified Keccak-256 hash of deployed runtime bytecode, including immutable constructor values. It is not the source hash or a token address.

Run npm run read -- pool 0xPOOL_ID or npm run read -- reservation 0xRESERVATION_ID, replacing placeholders with actual bytes32 IDs. The reader checks chain identity, runtime code and block hash, reads state at one confirmed block, and checks accounting or expiry consistency. Confirmations do not establish L1 finality.

## Reconcile history

Export a complete ordered ledger event history from deployment onward into NDJSON using the scanner, with no omitted windows. Run npm run reconcile -- history.ndjson 0xPOOL_ID. The CLI replays accounting, rejects duplicates and invalid transitions, then compares against the same historical block and ledger. Archive RPC access may be required. Matching accounting does not prove completeness, collateral, custody or actual asset settlement. Deep reorg protection and persistent checkpoints remain future work.

## Persistent index (Phase 4)
Requires Node.js >=22.13 with node:sqlite. Configure verified RPC_URL, CHAIN_ID, LEDGER_ADDRESS, LEDGER_CODE_HASH, CONFIRMATIONS, FROM_BLOCK (deployment block), INDEX_DB (local private SQLite file). Run npm run sync repeatedly to process up to four 500-block windows per invocation. Each window and its events are committed atomically; an empty window is also checkpointed. Restart resumes after the last committed block. npm run sync -- export emits stored NDJSON (offline export, not current-chain verification). A database is bound to chain, ledger, code hash and deployment block. If checkpoint hash differs or becomes insufficiently confirmed, synchronization stops without deleting history. Preserve the old database, independently verify the canonical chain, then rebuild into a new database from the verified deployment block. No automatic reorg rollback or completeness proof. Use one writer, monitor disk usage, and never commit database files.
