// A registry of factories by type: register one, ask whether it is there,
// list the types, and create from a config that names its `type`. Topologies
// are registered this way, and components by kind (a deck, dice) in one each.
// `missing(type)` words the error for a type nobody registered.
export function createFactoryRegistry({ missing = (type) => `No factory registered for type "${type}"` } = {}) {
  const factories = new Map()

  function register(type, factory) {
    factories.set(type, factory)
  }

  function create(config) {
    if (!config || !config.type) return null
    const factory = factories.get(config.type)
    if (!factory) throw new Error(missing(config.type))
    return factory(config)
  }

  function has(type) {
    return factories.has(type)
  }

  function getTypes() {
    return [...factories.keys()]
  }

  return { register, create, has, getTypes }
}
