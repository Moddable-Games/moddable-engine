import { createFactoryRegistry } from './factory-registry.js'

// One factory registry per kind of component (a deck, dice), each made the
// first time something registers or asks for that kind.
export function createComponentRegistry() {
  const kinds = new Map()

  function kind(componentType) {
    if (!kinds.has(componentType)) {
      kinds.set(componentType, createFactoryRegistry({
        missing: (type) => `No component factory registered for ${componentType} type "${type}"`,
      }))
    }
    return kinds.get(componentType)
  }

  return {
    register: (componentType, type, factory) => kind(componentType).register(type, factory),
    create: (componentType, config) => kind(componentType).create(config),
    has: (componentType, type) => kinds.has(componentType) && kinds.get(componentType).has(type),
    getTypes: (componentType) => (kinds.has(componentType) ? kinds.get(componentType).getTypes() : []),
  }
}
