// What the map generators share: a seeded shuffle, and a board laid out ring
// by ring about its centre in axial coordinates. Each generator once carried
// its own copy.

// Fisher-Yates in place, drawing from the generator's seeded rng
// (`rng.integer(min, max)`, both inclusive), so a seed always lays the same map.
export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rng.integer(0, i)
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

const DIRECTIONS = [
  { q: 1, r: 0 }, { q: 0, r: 1 }, { q: -1, r: 1 },
  { q: -1, r: 0 }, { q: 0, r: -1 }, { q: 1, r: -1 },
]

// The cells `radius` steps from the centre, walked from the top corner.
export function hexRing(radius) {
  if (radius === 0) return [{ q: 0, r: 0 }]
  const results = []
  let q = 0, r = -radius
  for (const direction of DIRECTIONS) {
    for (let step = 0; step < radius; step++) {
      results.push({ q, r })
      q += direction.q
      r += direction.r
    }
  }
  return results
}

// Every cell out to `rings`, each marked with the ring it lies on.
export function ringedBoard(rings) {
  const positions = []
  for (let ring = 0; ring <= rings; ring++) {
    for (const hex of hexRing(ring)) positions.push({ q: hex.q, r: hex.r, ring })
  }
  return positions
}
