import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateRecipeConsumption,
  getMaxServings,
  deductRecipeFromIngredients,
  deductOrderIngredients,
} from '../utils/inventory.js'

const sampleIngredients = [
  { id: 'sugar', name: 'سكر', unit: 'جرام', stock: 100 },
  { id: 'flour', name: 'طحين', unit: 'جرام', stock: 250 },
  { id: 'egg', name: 'بيض', unit: 'حبة', stock: 5 },
]

// قطعة كيك واحدة تحتاج: 20 جرام سكر، 50 جرام طحين، 1 بيضة
const cakeRecipe = [
  { ingredientId: 'sugar', amount: 20 },
  { ingredientId: 'flour', amount: 50 },
  { ingredientId: 'egg', amount: 1 },
]

test('calculateRecipeConsumption calculates exact deduction for 1 piece of cake', () => {
  const result = calculateRecipeConsumption(cakeRecipe, 1, sampleIngredients)
  assert.equal(result.isAllSufficient, true)
  assert.equal(result.items.length, 3)

  const sugar = result.items.find((i) => i.ingredientId === 'sugar')
  assert.equal(sugar.requiredPerUnit, 20)
  assert.equal(sugar.totalRequired, 20)
  assert.equal(sugar.currentStock, 100)
  assert.equal(sugar.remainingStock, 80)
  assert.equal(sugar.isSufficient, true)

  const flour = result.items.find((i) => i.ingredientId === 'flour')
  assert.equal(flour.totalRequired, 50)
  assert.equal(flour.remainingStock, 200)

  const egg = result.items.find((i) => i.ingredientId === 'egg')
  assert.equal(egg.totalRequired, 1)
  assert.equal(egg.remainingStock, 4)
})

test('calculateRecipeConsumption calculates exact deduction and shortage for 6 pieces of cake', () => {
  // 6 pieces need: 120g sugar (we have 100g -> shortage 20g), 300g flour (we have 250g -> shortage 50g), 6 eggs (we have 5 -> shortage 1)
  const result = calculateRecipeConsumption(cakeRecipe, 6, sampleIngredients)
  assert.equal(result.isAllSufficient, false)

  const sugar = result.items.find((i) => i.ingredientId === 'sugar')
  assert.equal(sugar.totalRequired, 120)
  assert.equal(sugar.isSufficient, false)
  assert.equal(sugar.shortage, 20)
})

test('getMaxServings calculates maximum possible servings correctly', () => {
  // sugar: 100 / 20 = 5
  // flour: 250 / 50 = 5
  // egg: 5 / 1 = 5
  // Total = 5
  assert.equal(getMaxServings(cakeRecipe, sampleIngredients).maxServings, 5)

  // If egg stock is reduced to 2:
  const limitedIngredients = sampleIngredients.map((i) => (i.id === 'egg' ? { ...i, stock: 2 } : i))
  const res = getMaxServings(cakeRecipe, limitedIngredients)
  assert.equal(res.maxServings, 2)
  assert.equal(res.limitingIngredient.id, 'egg')
})

test('deductRecipeFromIngredients accurately subtracts used quantities', () => {
  const updated = deductRecipeFromIngredients(sampleIngredients, cakeRecipe, 2)
  const sugar = updated.find((i) => i.id === 'sugar')
  const flour = updated.find((i) => i.id === 'flour')
  const egg = updated.find((i) => i.id === 'egg')

  // 2 cakes = 40g sugar, 100g flour, 2 eggs
  assert.equal(sugar.stock, 60)
  assert.equal(flour.stock, 150)
  assert.equal(egg.stock, 3)
})

test('deductOrderIngredients subtracts multiple product recipes from order items', () => {
  const products = [
    { id: 'cake', name: 'كيك', recipe: cakeRecipe },
    { id: 'coffee', name: 'قهوة', recipe: [{ ingredientId: 'sugar', amount: 5 }] },
  ]
  const orderItems = [
    { id: 'cake', qty: 1 }, // 20g sugar, 50g flour, 1 egg
    { id: 'coffee', qty: 2 }, // 10g sugar
  ]

  const updated = deductOrderIngredients(sampleIngredients, orderItems, products)
  const sugar = updated.find((i) => i.id === 'sugar')
  const flour = updated.find((i) => i.id === 'flour')
  const egg = updated.find((i) => i.id === 'egg')

  // Total sugar used: 20 + 10 = 30 -> 100 - 30 = 70
  assert.equal(sugar.stock, 70)
  assert.equal(flour.stock, 200)
  assert.equal(egg.stock, 4)
})
