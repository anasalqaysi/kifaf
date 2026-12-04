import test from 'node:test'
import assert from 'node:assert/strict'
import {
  convertUnit,
  normalizeRecipe,
  ingredientUnitCost,
  prepBatchCost,
  prepUnitCost,
  buildCostTree,
} from '../utils/costing.js'

const sampleIngredients = [
  { id: 'cheese', name: 'جبنة', unit: 'جرام', packagePrice: 40, packageSize: 500, stock: 1500 }, // 0.08/g
  { id: 'kiri', name: 'جبن كيري', unit: 'حبة', packagePrice: 18, packageSize: 24, stock: 72 }, // 0.75/pc
  { id: 'sugar', name: 'سكر', unit: 'كجم', packagePrice: 10, packageSize: 1, stock: 5 }, // 10/kg = 0.01/g
  { id: 'biscuit', name: 'بسكوت', unit: 'حبة', packagePrice: 12, packageSize: 40, stock: 80 }, // 0.30/pc
  { id: 'coffee', name: 'قهوة', unit: 'جرام', packagePrice: 60, packageSize: 1000, stock: 1000 }, // 0.06/g
  { id: 'legacy', name: 'فانيليا', unit: 'مل', costPerUnit: 0.05, stock: 200 },
]

const creamPrep = {
  id: 'tiramisu-cream',
  name: 'كريمة تراميسو',
  yieldAmount: 1000,
  yieldUnit: 'جرام',
  stock: 1000,
  items: [
    { type: 'ingredient', id: 'cheese', amount: 500, unit: 'جرام' }, // 500 * 0.08 = 40
    { type: 'ingredient', id: 'sugar', amount: 200, unit: 'جرام' }, // 0.2kg * 10 = 2
    { type: 'ingredient', id: 'kiri', amount: 4, unit: 'حبة' }, // 4 * 0.75 = 3
  ],
}

test('convertUnit converts weight and volume accurately', () => {
  assert.equal(convertUnit(500, 'جرام', 'كجم'), 0.5)
  assert.equal(convertUnit(1.5, 'كجم', 'جرام'), 1500)
  assert.equal(convertUnit(250, 'مل', 'لتر'), 0.25)
  assert.equal(convertUnit(2, 'لتر', 'مل'), 2000)
  assert.equal(convertUnit(6, 'حبة', 'حبة'), 6)
})

test('ingredientUnitCost computes package-based unit cost and falls back to legacy costPerUnit', () => {
  assert.equal(ingredientUnitCost(sampleIngredients[0]), 0.08)
  assert.equal(ingredientUnitCost(sampleIngredients[1]), 0.75)
  assert.equal(ingredientUnitCost(sampleIngredients[5]), 0.05)
})

test('prepBatchCost and prepUnitCost compute mixture cost across mixed units', () => {
  // 40 + 2 + 3 = 45 SAR for 1000g -> 0.045 SAR/g
  assert.equal(prepBatchCost(creamPrep, sampleIngredients), 45)
  assert.equal(prepUnitCost(creamPrep, sampleIngredients), 0.045)
})

test('buildCostTree calculates hierarchical costs for product with raw ingredients and prep', () => {
  // Tiramisu: 4 biscuits (1.20) + 10g coffee (0.60) + 100g cream (4.50) = 6.30 SAR
  const recipe = [
    { type: 'ingredient', id: 'biscuit', amount: 4, unit: 'حبة' },
    { type: 'ingredient', id: 'coffee', amount: 10, unit: 'جرام' },
    { type: 'prep', id: 'tiramisu-cream', amount: 100, unit: 'جرام' },
  ]
  const tree = buildCostTree(recipe, {
    ingredients: sampleIngredients,
    preparations: [creamPrep],
  })

  assert.equal(tree.totalCost, 6.3)
  assert.equal(tree.items.length, 3)

  const creamLine = tree.items[2]
  assert.equal(creamLine.type, 'prep')
  assert.equal(creamLine.cost, 4.5)
  assert.equal(creamLine.children.length, 3)

  // 100g / 1000g = 0.1 ratio: cheese 4.00 + sugar 0.20 + kiri 0.30 = 4.50
  const childrenSum = creamLine.children.reduce((s, c) => s + c.cost, 0)
  assert.equal(Math.round(childrenSum * 100) / 100, creamLine.cost)
  assert.equal(creamLine.children[0].amount, 50)
  assert.equal(creamLine.children[0].cost, 4)
})

test('normalizeRecipe supports legacy { ingredientId, amount } format', () => {
  const normalized = normalizeRecipe([
    { ingredientId: 'coffee', amount: 15 },
    { type: 'prep', id: 'tiramisu-cream', amount: 80, unit: 'جرام' },
  ])
  assert.deepEqual(normalized, [
    { type: 'ingredient', id: 'coffee', amount: 15, unit: '' },
    { type: 'prep', id: 'tiramisu-cream', amount: 80, unit: 'جرام' },
  ])
})
