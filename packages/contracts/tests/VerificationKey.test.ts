import os from "node:os"
import path from "node:path"
import { Cache, Field, Mina } from "o1js"
import { beforeAll, describe, expect, it } from "vitest"

import {
  FungibleToken,
  FungibleTokenAdmin,
  Pool,
  PoolFactory,
  PoolTokenHolder
} from "../dist"
import {
  poolHashMainnet,
  poolHashTestnet,
  poolTokenHolderHashMainnet,
  poolTokenHolderHashTestnet
} from "../src/pool/VerificationKey"

/**
 * Verification keys of every contract, not only the factory: a changed key breaks
 * upgrades, pool creation and proving against the deployed contracts. Keys are
 * network-dependent (Pickles domain-separates on the network id, and the pool contracts
 * embed the key of the contract they call), so each network is checked separately, and
 * the factory is compared against what is actually deployed on chain.
 *
 * Run against the Rust Pickles backend with:
 *   LUMINA_PROOF_BACKEND=rust moon run contracts:test-vk
 * Both backends must produce the same keys.
 */

const networks = {
  mainnet: {
    graphql: "https://api.minascan.io/node/mainnet/v1/graphql",
    // @lumina-dex/sdk luminadexFactories
    factory: "B62qmgn7v9BSL49ou2XQpvF5Zw2u23qJJyCKpjT3aTW8jkpqLjSdC4a",
    expected: {
      FungibleTokenAdmin: Field(
        18313778512774155670856755989313062419954804408798514573373489608748527149311n
      ),
      FungibleToken: Field(
        18335904450268115742916300374904684680550450188257481973810475185988053152387n
      ),
      Pool: poolHashMainnet,
      PoolTokenHolder: poolTokenHolderHashMainnet
    }
  },
  testnet: {
    graphql: "https://api.minascan.io/node/devnet/v1/graphql",
    factory: "B62qmd6mCFwMsVTbithqqSYMLgELaF5kZT714ea5MtR6gquB5stCBbz",
    expected: {
      FungibleTokenAdmin: Field(
        18691595165066726042633902806776623651617801388146374388725017604854573364243n
      ),
      FungibleToken: Field(
        11275266297357989434659649579180929660472107786900344600948115953037388411671n
      ),
      Pool: poolHashTestnet,
      PoolTokenHolder: poolTokenHolderHashTestnet
    }
  }
} as const

const deployedVerificationKeyHash = async (graphql: string, publicKey: string) => {
  const response = await fetch(graphql, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query: `query { account(publicKey: "${publicKey}") { verificationKey { hash } } }`
    })
  })
  if (!response.ok) throw new Error(`${graphql} answered ${response.status}`)
  const body = (await response.json()) as {
    data?: { account?: { verificationKey?: { hash?: string } } }
  }
  const hash = body.data?.account?.verificationKey?.hash
  if (!hash) throw new Error(`No verification key on chain for ${publicKey}`)
  return Field(BigInt(hash))
}

for (const [networkId, network] of Object.entries(networks)) {
  describe(`Verification keys on ${networkId}`, () => {
    const compiled: Record<string, Field> = {}

    beforeAll(async () => {
      Mina.setActiveInstance(Mina.Network({ networkId, mina: network.graphql }))

      // One cache per network: the same contract compiles to a different circuit on each,
      // and a shared directory would let one network read the other's entries.
      const cache = Cache.FileSystem(path.join(os.tmpdir(), `lumina-vk-cache-${networkId}`))

      for (const contract of [FungibleTokenAdmin, FungibleToken, PoolFactory, Pool, PoolTokenHolder]) {
        const { verificationKey } = await contract.compile({ cache })
        compiled[contract.name] = verificationKey.hash
      }
    }, 900000)

    for (const [name, hash] of Object.entries(network.expected)) {
      it(`${name} compiles to the expected verification key`, () => {
        expect(compiled[name]).toEqual(hash)
      })
    }

    it("PoolFactory compiles to the verification key deployed on chain", async () => {
      const deployed = await deployedVerificationKeyHash(network.graphql, network.factory)
      expect(compiled.PoolFactory).toEqual(deployed)
    }, 60000)
  })
}
