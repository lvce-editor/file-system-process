import type { MessagePort } from 'node:worker_threads'

export interface PortTuple {
  readonly port1: MessagePort
  readonly port2: MessagePort
}
