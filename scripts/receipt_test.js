// Checks the receipt parser against sample text. Run: node scripts/receipt_test.js
const assert = require('node:assert/strict');
const test = require('node:test');
const { parseReceipt, mergeReceipts, parseProductTitle, itemLookupUrl } = require('../public/receipt.js');

const foods = [
  { id: 'weruva', brand: 'Weruva', name: 'Cats in the Kitchen Grain-Free Pate', sizeNum: 3, sizeUnit: 'oz' },
  { id: 'tiki', brand: 'Tiki Cat', name: 'Luau Original', sizeNum: 2.8, sizeUnit: 'oz' },
  { id: 'orijen', brand: 'Orijen', name: 'Six Fish', sizeNum: 4, sizeUnit: 'lb' },
];

test('store receipt: quantities, non-food and totals', () => {
  const r = parseReceipt(`PETCO
123 Main Street
San Mateo, CA 94401
(650) 555-0100
12/28/2026 4:12 PM

TIKI CAT LUAU ORIGINAL 2.8OZ 5.97 T
3 @ 1.99
ORIJEN SIX FISH 4LB 38.99 T
CAT LITTER UNSCENTED 20LB 15.99 T
BANANAS 1.29
SUBTOTAL 62.24
TAX 5.60
TOTAL 67.84
VISA ending 1234`, foods);
  assert.equal(r.store, 'Petco');
  assert.deepEqual(r.items.map(i => [i.foodId, i.units]), [['tiki', 3], ['orijen', 1]]);
  assert.equal(r.others.length, 2);
});

test('online order: wrapped title, case size times quantity', () => {
  const r = parseReceipt(`chewy
Order placed December 20, 2026

Fancy Feast Classic Pate Tender Beef
Feast Grain-Free Canned Cat Food,
3-oz, case of 24
Qty: 2
$31.68

Orijen Six Fish Dry Cat Food, 4-lb bag
Qty: 1
$38.99
Order Total $70.67`, foods);
  assert.equal(r.store, 'Chewy');
  assert.equal(r.items.length, 2);
  const [fancy, orijen] = r.items;
  assert.equal(fancy.foodId, null);
  assert.equal(fancy.brand, 'Fancy Feast');
  assert.equal(fancy.units, 48);
  assert.equal(fancy.type, 'wet');
  assert.deepEqual([fancy.sizeNum, fancy.sizeUnit], [3, 'oz']);
  assert.deepEqual(fancy.proteins, ['beef']);
  assert.match(fancy.name, /^Classic Pate Tender Beef Feast Grain-Free/);
  assert.equal(orijen.foodId, 'orijen');
});

test('"Pack of 12" and a misread letter', () => {
  const r = parseReceipt(`Amazon.com
Tiki Cat Luau Orlginal 2.8 oz (Pack of 12)
$24.99
Qty: 1`, foods);
  assert.equal(r.items[0].foodId, 'tiki');
  assert.equal(r.items[0].units, 12);
});

test('a different size is a different food', () => {
  const r = parseReceipt('ORIJEN SIX FISH 12LB 89.99', foods);
  assert.equal(r.items[0].foodId, null);
  assert.equal(r.items[0].sizeNum, 12);
});

test('two equally likely foods are left for the user', () => {
  const twins = [
    { id: 'a', brand: 'Weruva', name: 'Paw Lickin Chicken', sizeNum: 3, sizeUnit: 'oz' },
    { id: 'b', brand: 'Weruva', name: 'Paw Lickin Duck', sizeNum: 3, sizeUnit: 'oz' },
  ];
  const r = parseReceipt('WERUVA PAW LICKIN 3OZ 1.99', twins);
  assert.equal(r.items[0].foodId, null);
  assert.equal(r.items[0].ambiguous, true);
});

test('markup characters never reach a product name', () => {
  const r = parseReceipt('Sheba <img src=x> Pate 2.6 oz 1.29', []);
  assert.doesNotMatch(r.items[0].name, /[<>]/);
});

test('no products', () => {
  const r = parseReceipt('TOTAL 4.99\nTHANK YOU', foods);
  assert.deepEqual([r.items, r.others], [[], []]);
});

const TARGET = `071950365 FD BARS            NF      $2.10
Regular Price $6.99
HOME
083131772 WET CAT FOOD       T       $0.99
083131772 WET CAT FOOD       1       $0.99
a          083130464 WET CAT FOOD       T       $0.99
083137592 Kindfull           T       $0.90
Regular Price $1.29
083139999 PET FOOD           T       $1.49
NON RETAIL
004100019 TARGET BAG         TP      $0.00
Bag Fee                   $0.10
SUBTOTAL     $25.35
Target Circle Card 5%      $0.87 -`;

test('Target: item numbers identify "WET CAT FOOD" lines', () => {
  const r = parseReceipt(TARGET, []);
  assert.equal(r.store, 'Target');
  assert.deepEqual(r.items.map(i => [i.code, i.brand, i.units]), [
    ['target:083131772', 'Fancy Feast', 2], ['target:083130464', 'Fancy Feast', 1],
    ['target:083137592', 'Kindfull', 1], ['target:083139999', '', 1]]);
  assert.equal(r.items[1].name, 'Classic Paté Gourmet Tender Beef Feast');
  assert.equal(r.items[2].name, 'Chicken Pate Recipe for Indoor Cats');
  assert.equal(r.items[3].name, '');
  assert.deepEqual(r.others.map(o => o.text), ['FD BARS']);
});

test('a remembered item number finds its food', () => {
  const r = parseReceipt(TARGET, [{ id: 'x', brand: 'Anything', name: 'At all', storeCodes: ['target:083139999'] }]);
  assert.equal(r.items[3].foodId, 'x');
});

test('sibling flavors are never confused', () => {
  const names = ['Classic Paté Tender Beef & Chicken Feast', 'Gravy Lovers Beef Feast In Roasted Beef Flavor Gravy', 'Classic Paté Tender Beef Feast'];
  const pantry = names.map((name, i) => ({ id: String(i), brand: 'Fancy Feast', name, sizeNum: 3, sizeUnit: 'oz' }));
  const match = t => parseProductTitle(t, pantry).foodId;
  assert.equal(match('Purina Fancy Feast Classic Paté Gourmet Wet Cat Food Tender Beef Feast - 3oz'), '2');
  assert.equal(match('Purina Fancy Feast Classic Paté Gourmet Wet Cat Food Tender Beef & Chicken Feast - 3oz'), '0');
  assert.equal(match('Purina Fancy Feast Grilled Gourmet Wet Cat Food Beef Feast In Gravy - 3oz'), null);
  assert.equal(match('Purina Fancy Feast Classic Paté Gourmet Wet Cat Food Tender Liver & Chicken Feast - 3oz'), null);
});

test('lookup links', () => {
  assert.equal(itemLookupUrl('target:083131772'), 'https://www.target.com/s?searchTerm=083-13-1772');
  assert.equal(itemLookupUrl('petco:012345678901'), null);
});

test('a case size split across lines still counts', () => {
  const r = parseReceipt(`Weruva Cats in the Kitchen Grain-Free
Pate Canned Cat Food, 3-0z can, case
of 12
$23.88
Qty: 2`, foods);
  assert.equal(r.items[0].units, 24);
  assert.equal(r.items[0].name, 'Cats in the Kitchen Grain-Free Pate');
});

const APP_1 = `Purina Fancy Feast Classic
Paté Gourmet Wet Cat Food
Turkey & Giblets Feast - 30z          >
$0.99 unit price
Qty 1
Fancy Feast Tender Chicken
Flavor Wet Cat Food - 3.330z         3
$0.99 unit price
Qty 2
IAMS Perfect Portions Healthy`;
const APP_2 = `Today                   Help
$0.99 unit price
Qty 1
Fancy Feast Tender Chicken
Flavor Wet Cat Food - 3.33oz
$0.99 unit price
Qty 2
IAMS Perfect Portions Healthy
Chicken Flavor Pate Kitten Wet
Cat Food - 2.6oz
$1.49 unit price
Qty 1
Purina Fancy Feast Classic
Paté Gourmet Wet Cat Food
Tender Turkey Feast Kitten - 3oz
$0.99 unit price
Qty 1`;

test('overlapping screenshots: repeats counted once, cut-off items set aside', () => {
  const r = mergeReceipts([APP_1, APP_2].map(t => parseReceipt(t, [])));
  assert.deepEqual(r.items.map(i => [i.name, i.units, i.seenIn]), [
    ['Classic Paté Gourmet Turkey & Giblets Feast', 1, 1],
    ['Tender Chicken Flavor', 2, 2],
    ['Perfect Portions Healthy Chicken Flavor Pate Kitten', 1, 1],
    ['Classic Paté Gourmet Tender Turkey Feast Kitten', 1, 1]]);
  assert.deepEqual(r.items.map(i => i.proteins), [['turkey'], ['chicken'], ['chicken'], ['turkey']]);
  assert.deepEqual(r.others.map(o => o.text), ['IAMS Perfect Portions Healthy']);
});

test('the same line twice in one image is two purchases', () => {
  const line = 'Sheba Perfect Portions Pate Chicken 2.64 oz 1.29';
  const r = mergeReceipts([parseReceipt(`${line}\n${line}`, [])]);
  assert.equal(r.items.length, 2);
});

test('blank lines after every line do not split a title', () => {
  const r = parseReceipt(`Today                    Help

$0.99 unit price

Qty 1

Purina Fancy Feast Grilled

Chicken Flavor Gravy Wet Cat

Food - 30z                                 >
$0.99 unit orice

Qty 1`, []);
  assert.deepEqual(r.items.map(i => [i.brand, i.name, i.sizeNum]), [['Fancy Feast', 'Grilled Chicken Flavor Gravy', 3]]);
  assert.deepEqual(r.others, []);
});
