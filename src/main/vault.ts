import type { HostMessage, VaultOperation } from '../shared/contract'

export const storageUnavailable = 'Your computer’s password manager is unavailable. Unlock it, then try signing in again.'

export type VaultReader = (op: VaultOperation, value?: string) => Promise<string | null>

// Host side of the vault request/response channel. Every failure is replaced
// with the user-facing storage message so private paths or provider payloads
// never cross the process seam.
export async function vaultResponse(id: number, op: VaultOperation, value: string | undefined, vault: VaultReader): Promise<HostMessage> {
  try { return { type: 'vault-result', id, value: await vault(op, value) } }
  catch { return { type: 'vault-result', id, error: storageUnavailable } }
}
