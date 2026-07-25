import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { Cache, Mina, setBackend, setProofSystemBackend } from "o1js"
import { cdnContracts } from "./contracts.ts"

/**
 * Print the verification key hash of every CDN contract for one backend, to check that
 * the Rust Pickles backend produces the same keys as the OCaml one (the deployed
 * contracts depend on it). The pool contracts embed a network-dependent key, so the
 * network is part of the answer.
 *
 * LUMINA_PROOF_BACKEND=rust|o1js node --experimental-strip-types scripts/vk-hashes.ts [networkId]
 */

const proofBackend = process.env.LUMINA_PROOF_BACKEND ?? "rust"
if (proofBackend === "rust") {
	setProofSystemBackend("rust")
	setBackend("wasm")
}

const networkId = (process.argv[2] ?? "testnet") as "testnet" | "mainnet"
Mina.setActiveInstance(
	Mina.Network({
		networkId,
		mina: `https://api.minascan.io/node/${networkId === "mainnet" ? "mainnet" : "devnet"}/v1/graphql`
	})
)

// A throwaway cache: this compares compilation output, not cache contents.
const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), `vk-hashes-${proofBackend}-${networkId}-`))
const cache = Cache.FileSystem(cacheDir)

console.log(`backend: ${proofBackend}, network: ${networkId}`)
for (const { contract } of cdnContracts) {
	const { verificationKey } = (await contract.compile({ cache })) as { verificationKey: { hash: unknown } }
	console.log(`${contract.name}: ${verificationKey.hash.toString()}`)
}

await fs.rm(cacheDir, { recursive: true, force: true })
