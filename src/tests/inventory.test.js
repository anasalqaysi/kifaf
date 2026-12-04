import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getMaxServings,
  getMaxPrepBatches,
  deductRecipeFromIngredients,
  deductOrderStock,
} from '../utils/inventory.js'

const sampleIngredients = [
  { id: 'sugar', name: 'سكر', unit: 'كجم', stock: 0.1 }, // 100g
  { id: 'flour', name: 'طحين', unit: 'جرام', stock: 250 },
  { id: 'egg', name: 'بيض', unit: 'حبة', stock: 5 },
]

const samplePreparations = [
  {
    id: 'cream',
    name: 'كريمة تراميسو',
    yieldAmount: 1000,
    yieldUnit: 'جرام',
    stock: 400,
    items: [{ type: 'ingredient', id: 'sugar', amount: 50, unit: 'جرام' }],
  },
]

// قطعة كيك واحدة تحتاج: 20 جرام سكر، 50 جرام طحين، 1 بيضة
const cakeRecipe = [
  { ingredientId: 'sugar', amount: 20, unit: 'جرام' },
  { ingredientId: 'flour', amount: 50, unit: 'جرام' },
  { ingredientId: 'egg', amount: 1, unit: 'حبة' },
]

test('getMaxServings calculates maximum possible servings with unit conversion and preparations', () => {
  // sugar: 0.1kg (100g) / 20g = 5; flour: 250/50 = 5; egg: 5/1 = 5
  assert.equal(getMaxServings(cakeRecipe, sampleIngredients).maxServings, 5)

  // With prep: cream stock 400g, needs 150g per piece -> max 2 pieces
  const tiramisuRecipe = [
    { type: 'ingredient', id: 'egg', amount: 1, unit: 'حبة' },
    { type: 'prep', id: 'cream', amount: 150, unit: 'جرام' },
  ]
  const res = getMaxServings(tiramisuRecipe, sampleIngredients, samplePreparations)
  assert.equal(res.maxServings, 2)
  assert.equal(res.limitingIngredient.id, 'cream')
  assert.equal(res.limitingIngredient.type, 'prep')
})

test('getMaxPrepBatches calculates maximum preparation batches from raw ingredients', () => {
  // sugar has 0.1kg = 100g, prep needs 50g -> 2 batches
  assert.equal(getMaxPrepBatches(samplePreparations[0], sampleIngredients).maxServings, 2)
})

test('deductRecipeFromIngredients accurately subtracts converted quantities', () => {
  const updated = deductRecipeFromIngredients(sampleIngredients, cakeRecipe, 2)
  const sugar = updated.find((i) => i.id === 'sugar')
  const flour = updated.find((i) => i.id === 'flour')
  const egg = updated.find((i) => i.id === 'egg')

  // 2 cakes = 40g (0.04kg) sugar, 100g flour, 2 eggs
  assert.equal(sugar.stock, 0.06)
  assert.equal(flour.stock, 150)
  assert.equal(egg.stock, 3)
})

test('deductOrderStock deducts ingredients and preps for recipe products without touching product.stock, and deducts product.stock only for non-recipe products', () => {
  const products = [
    { id: 'cake', name: 'كيك', stock: 10, recipe: cakeRecipe },
    { id: 'tiramisu', name: 'تراميسو', stock: 10, recipe: [{ type: 'prep', id: 'cream', amount: 100, unit: 'جرام' }] },
    { id: 'water', name: 'ماء', stock: 15, recipe: [] },
  ]
  const orderItems = [
    { id: 'cake', qty: 1 }, // 20g (0.02kg) sugar, 50g flour, 1 egg
    { id: 'tiramisu', qty: 2 }, // 200g cream
    { id: 'water', qty: 3 }, // 3 bottles
  ]

  const result = deductOrderStock({
    ingredients: sampleIngredients,
    preparations: samplePreparations,
    orderItems,
    products,
  })

  assert.equal(result.ingredients.find((i) => i.id === 'sugar').stock, 0.08)
  assert.equal(result.ingredients.find((i) => i.id === 'flour').stock, 200)
  assert.equal(result.ingredients.find((i) => i.id === 'egg').stock, 4)
  assert.equal(result.preparations.find((p) => p.id === 'cream').stock, 200)

  // Recipe products keep stock untouched; non-recipe product stock decreases
  assert.equal(result.products.find((p) => p.id === 'cake').stock, 10)
  assert.equal(result.products.find((p) => p.id === 'tiramisu').stock, 10)
  assert.equal(result.products.find((p) => p.id === 'water').stock, 12)
})
