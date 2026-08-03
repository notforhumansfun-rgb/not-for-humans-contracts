# Contract test fixtures

`p5-1.0.0-sepolia.base64.txt` is the exact 217,072-byte base64/gzip payload reconstructed from the 10 immutable Sepolia `p5@1.0.0` dependency chunks recorded in `../onchain-dependency-lock.json`.

- Payload keccak256: `0x54c6d82809df1edadddb0651987e261be7a2fe5ee879d956f3fe9d424810d7a0`
- Decompressed source bytes: `623012`
- Decompressed source keccak256: `0xc311e628c1cbdca448a5e088519a5981cefc3fa5e405b70fc3cab8f56c54a1b4`

The dependency verifier regenerated and checked this payload against Sepolia before it entered the local fixture set. Tests must still verify its hash before deploying chunks; this file does not replace the chain-level dependency lock or the final predeployment verification.
