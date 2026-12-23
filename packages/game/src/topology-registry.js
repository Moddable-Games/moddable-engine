import { createFactoryRegistry } from './factory-registry.js'

export function createTopologyRegistry() {
  return createFactoryRegistry({ missing: (type) => `No topology factory registered for type "${type}"` })
}
