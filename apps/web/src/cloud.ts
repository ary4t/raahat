import { Amplify } from 'aws-amplify'
import { generateClient } from 'aws-amplify/api'
import type { Action, DemoState } from '@raahat/workflow'

const outputs = import.meta.glob('../amplify_outputs.json', { eager: true, import: 'default' })
const config = outputs['../amplify_outputs.json'] as Parameters<typeof Amplify.configure>[0] | undefined

export interface Snapshot {
  version: number
  state: DemoState
  assignedToMe: boolean
}

export interface CloudCommand {
  action: Action['type']
  bundleId: string
  shelterId: string
  version: number
  operationId: string
}

type WireResult = { ok: boolean; code: string; message: string; snapshot: string }
const fields = 'ok code message snapshot'

function parseSnapshot(snapshot: string): Snapshot {
  const value = JSON.parse(snapshot) as Partial<Snapshot> | null
  if (!value || typeof value.version !== 'number' || !value.state || typeof value.assignedToMe !== 'boolean') {
    throw new Error('The sandbox does not expose the current dispatch API.')
  }
  return value as Snapshot
}

function configureCloud(config: Parameters<typeof Amplify.configure>[0]) {
  Amplify.configure(config)
  const client = generateClient()

  return {
    async read(): Promise<Snapshot> {
      const result = await client.graphql<{ getRun: WireResult }>({
        query: `query GetRun { getRun { ${fields} } }`,
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.getRun?.ok) throw new Error('Run unavailable')
      return parseSnapshot(result.data.getRun.snapshot)
    },
    async send(command: CloudCommand) {
      const result = await client.graphql<{ runCommand: WireResult }>({
        query: `mutation RunCommand($operationId: String!, $version: Int!, $action: String!, $bundleId: String!, $shelterId: String!) {
          runCommand(operationId: $operationId, version: $version, action: $action, bundleId: $bundleId, shelterId: $shelterId) { ${fields} }
        }`,
        variables: { ...command },
        authMode: 'userPool',
      })
      if (!('data' in result) || !result.data.runCommand) throw new Error('Command unavailable')
      const { snapshot, ...outcome } = result.data.runCommand
      return { ...outcome, snapshot: parseSnapshot(snapshot) }
    },
  }
}

export const cloud = config ? configureCloud(config) : undefined
