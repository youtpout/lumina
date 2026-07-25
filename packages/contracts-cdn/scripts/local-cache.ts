import fs from "node:fs/promises"
import path from "node:path"
import { contractsVersion as defaultVersion, networks } from "@lumina-dex/sdk/constants"

/**
 * Copy the generated cache bundle into the dex-ui public directory, so `next dev`
 * serves it from its own origin (see NEXT_PUBLIC_LUMINA_CACHE_ORIGIN). Used to run the
 * UI against a locally generated cache instead of the CDN, which is required for the
 * Rust backend entries.
 *
 * node --experimental-strip-types scripts/local-cache.ts [network]
 */

const __dirname = path.dirname(new URL(import.meta.url).pathname)

const network = (process.argv[2] ?? "mina:devnet") as (typeof networks)[number]
if (!networks.includes(network)) throw new Error(`Invalid network argument. Expected one of: ${networks.join(", ")}`)

const version = process.argv[3]?.trim() || process.env.CONTRACTS_VERSION_OVERRIDE?.trim() || defaultVersion

const source = path.resolve(__dirname, `../tmp/contract-cache/${network}/v${version}`)
const publicDir = path.resolve(__dirname, "../../dex-ui/public/contract-cache")

// Verification keys do not depend on the network, and the worker falls back to
// mina:mainnet while no wallet has reported one, so both mina bundles get the same
// files. The zeko networks read the mina ones (see assetBase in the sdk).
const targets = ["mina:devnet", "mina:mainnet"].map((n) => path.resolve(publicDir, `${n}/v${version}`))

await fs.access(source).catch(() => {
	throw new Error(`No cache bundle at ${source}. Run compile-contracts.ts then create-cache.ts first.`)
})

for (const target of targets) {
	await fs.rm(target, { recursive: true, force: true })
	await fs.mkdir(target, { recursive: true })
	await fs.cp(source, target, { recursive: true })
	console.log(`Copied cache bundle to ${target}`)
}
