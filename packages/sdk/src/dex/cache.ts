import { unzipSync } from "fflate"
import { contractsVersion, luminaCdnOrigin } from "../constants"
import { prefixedLogger } from "../helpers/debug"
import type { Networks } from "../machines/wallet/types"

type CachedFile = { file: string; data: Uint8Array }
type CacheList = Record<string, CachedFile>

const logger = prefixedLogger("[CACHE]")

export const createCacheList = (cacheList: CachedFile[]) =>
	cacheList.reduce((acc: CacheList, { file, data }) => {
		acc[file] = { file, data }
		return acc
	}, {})

const fetchWithRetry =
	(retries = 3) =>
	async (url: string, options: RequestInit): Promise<Response> => {
		for (let i = 0; i < retries; i++) {
			try {
				const response = await fetch(url, options)
				if (response.ok) return response
			} catch (error) {
				if (i === retries - 1) throw error
				await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** i)) // Exponential backoff
			}
		}
		throw new Error("Max retries reached")
	}

/**
 * Origin the contract cache is fetched from. Defaults to the Lumina CDN, and can be
 * pointed at a locally generated cache (see contracts-cdn) with
 * `NEXT_PUBLIC_LUMINA_CACHE_ORIGIN`, which is how the Rust backend cache is served in
 * development. The o1js Rust backend writes cache entries the CDN bundle does not
 * carry yet, so a local origin is needed to benefit from them.
 */
const cacheOrigin = () => {
	const fromEnv =
		typeof process !== "undefined"
			? (process.env?.NEXT_PUBLIC_LUMINA_CACHE_ORIGIN ?? process.env?.LUMINA_CACHE_ORIGIN)
			: undefined
	const fromGlobal = (globalThis as { LUMINA_CACHE_ORIGIN?: string }).LUMINA_CACHE_ORIGIN
	return fromEnv || fromGlobal || luminaCdnOrigin
}

const assetBase = (network: Networks) => {
	//TODO: On Zeko mainnet, make sure the constants are the same.
	const n = {
		"mina:devnet": "mina:devnet",
		"mina:mainnet": "mina:mainnet",
		"zeko:testnet": "mina:devnet",
		"zeko:mainnet": "mina:mainnet"
	}[network]
	return `${cacheOrigin()}/contract-cache/${n}/v${contractsVersion}`
}

/**
 * Fetch cache contracts one by one with Promise.all
 * @returns CacheList
 */
export const fetchCachedContracts = async (network: Networks) => {
	const headers = new Headers([["Accept-Encoding", "br, gzip, deflate"]])

	const base = assetBase(network)

	const manifestUrl = new URL(`${base}/manifest.json`)

	const manifest = await fetch(manifestUrl.toString(), { headers })
	if (!manifest.ok) throw new Error(`Failed to fetch manifest: ${manifest.statusText}`)

	const json = (await manifest.json()) as { cache: string[] }

	const cacheList = await Promise.all(
		json.cache
			.filter((x: string) => !x.includes("-pk-") && !x.includes(".header"))
			.map(async (file: string) => {
				const response = await fetchWithRetry(3)(`${base}/cache/${file}.txt`, { headers })
				return {
					file,
					data: new Uint8Array(await response.arrayBuffer())
				}
			})
	)

	return createCacheList(cacheList)
}

type CacheData = {
	persistentId: string
	uniqueId: string
	dataType: "string" | "bytes"
}

/**
 * Fetch zipped contracts and unzip them. This is faster than fetchCachedContracts.
 * @returns CacheList
 */
export const fetchZippedContracts = async (network: Networks) => {
	const response = await fetch(`${assetBase(network)}/bundle.zip`)
	if (!response.ok) throw new Error(`Failed to fetch contracts: ${response.statusText}`)

	const zipBuffer = await response.arrayBuffer()
	const data = unzipSync(new Uint8Array(zipBuffer as ArrayBufferLike)) as unknown as Record<string, Uint8Array>

	const cacheList = Object.entries(data).map(([file, data]) => ({
		// Only the added `.txt` extension is stripped: Rust cache keys may contain dots.
		file: file.replace(/\.txt$/, ""),
		data: new Uint8Array(data)
	}))

	return createCacheList(cacheList)
}

export const readCache = (files: CacheList) => ({
	read({ persistentId, dataType }: CacheData) {
		// Entries are keyed by file name. jsoo ids only differ from it by underscores,
		// but the Rust backend keys entries by a hash that must be matched verbatim.
		const id = persistentId in files ? persistentId : persistentId.replaceAll("_", "")
		if (!files[id]) {
			logger.warn(`${id} not found.`)
			return undefined
		}

		// Both data types are served as raw bytes: o1js decodes `string` entries itself,
		// and the Rust backend stores its compiled program indexes as `bytes`.
		logger.debug(`${id} found (${dataType}).`)
		return files[id].data
	},
	write({ persistentId, uniqueId, dataType }: CacheData) {
		logger.warn("writing to the cache, this should not happen.", {
			persistentId,
			uniqueId,
			dataType
		})
	},
	canWrite: false
})
