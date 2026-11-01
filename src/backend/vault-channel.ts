import type { WorkerMessage, VaultOperation } from '../shared/contract'

interface Pending { resolve: (value: string | null) => void; reject: (error: Error) => void }

// Worker side of the vault request/response channel. Correlation is explicit:
// only the exact request id settles its promise; unknown ids are ignored.
export class VaultChannel {
  private next = 0
  private requests = new Map<number, Pending>()
  constructor(private post: (message: WorkerMessage) => void) {}
  request(op: VaultOperation, value?: string): Promise<string | null> {
    const id = ++this.next
    return new Promise((resolve, reject) => {
      this.requests.set(id, { resolve, reject })
      this.post({ type: 'vault', id, op, value })
    })
  }
  settle(id: number, value?: string | null, error?: string): boolean {
    const pending = this.requests.get(id)
    if (!pending) return false
    this.requests.delete(id)
    if (error !== undefined) pending.reject(Error(error))
    else pending.resolve(value ?? null)
    return true
  }
}
