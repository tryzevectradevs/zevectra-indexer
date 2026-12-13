# Zevectra Indexer

Read-only EVM event scanner for the CapacityLedger prototype. Supports configured RPC, expected chain ID, ledger address, start and end blocks, and confirmation depth. No deployed contract address or trusted RPC is assumed. No private key is needed.

Node 22+: npm install; npm test. Supply RPC_URL, CHAIN_ID, LEDGER_ADDRESS, FROM_BLOCK and TO_BLOCK, optionally CONFIRMATIONS (default 20), then npm start. Outputs NDJSON to stdout; errors to stderr. Scan ranges are limited to 10000 blocks and paged into 500-block windows. Use a trusted RPC and verify the contract bytecode and deployment before interpreting events. Events represent operator-declared capacity, not proof of custody. Confirmation depth is a heuristic, not finality proof; this scanner does not persist cursors or handle deep reorgs.
