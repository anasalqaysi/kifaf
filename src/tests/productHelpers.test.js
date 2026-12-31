import test from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveProductRecipe,
  getEffectiveProductPrice,
  getAddonRecipeItems,
  getCartLineKey,
  computeCartLineUnitPrice,
  normalizeProductAddons,
} from '../utils/productHelpers.js'
import { deductOrderStock } from '../utils/inventory.js'
import { computeStatusTransition } from '../utils/orderStatusTransition.js'

test('resolveProductRecipe resolves live linked recipe and falls back to inline recipe', () => {
  const recipes = [
    { id: 'rec1', name: 'كيكة العسل', size: '6 إنش', items: [{ type: 'ingredient', id: 'ing1', amount: 120, unit: 'جرام' }] },
  ]
  const linkedProd = { id: 'p1', recipeId: 'rec1', recipe: [] }
  const legacyProd = { id: 'p2', recipe: [{ ingredientId: 'ing2', amount: 50, unit: 'مل' }] }

  assert.deepEqual(resolveProductRecipe(linkedProd, recipes), recipes[0].items)
  assert.deepEqual(resolveProductRecipe(legacyProd, recipes), legacyProd.recipe)
})

test('getEffectiveProductPrice calculates percent and fixed discounts accurately', () => {
  assert.deepEqual(getEffectiveProductPrice({ price: 100, discountType: 'none', discountValue: 20 }), {
    basePrice: 100,
    finalPrice: 100,
    discountAmount: 0,
    discountPercent: 0,
    hasDiscount: false,
  })

  assert.deepEqual(getEffectiveProductPrice({ price: 100, discountType: 'percent', discountValue: 15 }), {
    basePrice: 100,
    finalPrice: 85,
    discountAmount: 15,
    discountPercent: 15,
    hasDiscount: true,
  })

  assert.deepEqual(getEffectiveProductPrice({ price: 80, discountType: 'fixed', discountValue: 20 }), {
    basePrice: 80,
    finalPrice: 60,
    discountAmount: 20,
    discountPercent: 25,
    hasDiscount: true,
  })

  // Clamp fixed discount to base price
  assert.equal(getEffectiveProductPrice({ price: 30, discountType: 'fixed', discountValue: 50 }).finalPrice, 0)
})

test('getCartLineKey and computeCartLineUnitPrice differentiate addon combinations', () => {
  assert.equal(getCartLineKey('p1', []), 'p1')
  assert.equal(getCartLineKey('p1', ['a2', 'a1']), 'p1__a1,a2')
  assert.equal(getCartLineKey('p1', ['a1', 'a2']), 'p1__a1,a2')

  const prod = { price: 100, discountType: 'percent', discountValue: 10 }
  const addons = [{ id: 'a1', name: 'صوص', price: 5 }, { id: 'a2', name: 'مجاني', price: 0 }]
  assert.equal(computeCartLineUnitPrice(prod, addons), 95)
})

test('deductOrderStock and cancel transition handle live recipes and inventory-linked addons', () => {
  const ingredients = [
    { id: 'ing_flour', name: 'دقيق', unit: 'جرام', stock: 1000 },
    { id: 'ing_caramel', name: 'كراميل', unit: 'مل', stock: 200 },
  ]
  const recipes = [
    { id: 'rec_cake', name: 'كيكة', size: '6 إنش', items: [{ type: 'ingredient', id: 'ing_flour', amount: 250, unit: 'جرام' }] },
  ]
  const products = [
    { id: 'p_cake', name: 'كيكة العسل', price: 120, stock: 10, recipeId: 'rec_cake', recipe: [] },
  ]
  const selectedAddons = [
    { id: 'ad1', name: 'كراميل إضافي', price: 5, linkType: 'ingredient', linkId: 'ing_caramel', linkAmount: 30, linkUnit: 'مل' },
  ]

  assert.equal(getAddonRecipeItems(selectedAddons).length, 1)

  const orderItems = [{ id: 'p_cake', qty: 2, addons: selectedAddons }]
  const deducted = deductOrderStock({ ingredients, preparations: [], recipes, orderItems, products })

  assert.equal(deducted.ingredients.find((i) => i.id === 'ing_flour').stock, 500)
  assert.equal(deducted.ingredients.find((i) => i.id === 'ing_caramel').stock, 140)
  assert.equal(deducted.products[0].stock, 10)

  // Cancel order should restore both recipe ingredients and addon ingredients
  const order = { id: 'o1', status: 'جديد', items: orderItems }
  const cancelled = computeStatusTransition(order, 'ملغي', {
    customers: [],
    products: deducted.products,
    ingredients: deducted.ingredients,
    preparations: [],
    recipes,
  })
  const restoredFlour = cancelled.ingredientUpdates.find((u) => u.id === 'ing_flour')
  const restoredCaramel = cancelled.ingredientUpdates.find((u) => u.id === 'ing_caramel')
  assert.equal(restoredFlour.stock, 1000)
  assert.equal(restoredCaramel.stock, 200)
})

test('normalizeProductAddons preserves available flag and defaults to true', () => {
  const normalized = normalizeProductAddons([
    { id: 'a1', name: 'متوفر', price: 5 },
    { id: 'a2', name: 'نافد', price: 3, available: false },
    { id: 'a3', name: 'متاح صريح', price: 0, available: true },
  ])
  assert.equal(normalized[0].available, true)
  assert.equal(normalized[1].available, false)
  assert.equal(normalized[2].available, true)
})
