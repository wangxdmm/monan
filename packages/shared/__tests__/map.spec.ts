import { describe, expect, it } from 'vitest'
import { groupBy } from '../src'

describe('map', () => {
  it('groupBy groups items and flattens mapped values', () => {
    const items = [
      { type: 'fruit', names: ['apple', 'pear'] },
      { type: 'vegetable', names: ['carrot'] },
      { type: 'fruit', names: ['banana'] },
    ]

    expect(groupBy(items, item => item.type, item => item.names)).toEqual(
      new Map([
        ['fruit', ['apple', 'pear', 'banana']],
        ['vegetable', ['carrot']],
      ]),
    )
  })

  it('groupBy returns an empty map for an empty array', () => {
    expect(groupBy([], item => item, item => [item])).toEqual(new Map())
  })
})
