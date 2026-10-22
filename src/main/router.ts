import {
  operations, validate, type HostHandlers, type HostOperation,
  type LibraryOperation, type Operation, type Request, type Result
} from '../shared/contract'

export interface RouterDependencies {
  // Sender and frame validation belong to the host shell; the router keeps the
  // authorization decision ahead of validation exactly as the IPC seam did.
  authorized: (event: unknown) => boolean
  ready: Promise<void>
  host: HostHandlers
  send: <K extends LibraryOperation>(request: Request<K>) => Promise<Result<K>>
}

// The one public dispatcher. It reads the declared owner and ready policy, so
// there is no second host/library routing list in the Electron entry point.
export function createCommandRouter(dependencies: RouterDependencies) {
  return async function route(event: unknown, value: unknown): Promise<unknown> {
    if (!dependencies.authorized(event)) throw Error('Unauthorized sender')
    validate(value)
    const request = value as Request<Operation>
    const definition = operations[request.op]
    if (definition.requiresReady) await dependencies.ready
    if (definition.owner === 'host') {
      const handler = dependencies.host[request.op as HostOperation] as unknown as (request: Request<Operation>) => Promise<Result<Operation>>
      return handler(request)
    }
    return dependencies.send(request as Request<LibraryOperation>)
  }
}
