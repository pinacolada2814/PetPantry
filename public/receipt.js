/* ═══════════════════════════════════════════════════════════
   Pet Pantry- receipt.js  (reads receipts and order screenshots)

   Two halves:
   1. readReceiptImage()- turns a photo or screenshot into text with
      Tesseract, in the browser. The image never leaves the device, and
      there is no API key or per-scan cost.
   2. parseReceipt()- turns that text into pantry lines. Pure functions
      with no DOM, so scripts/receipt_test.js can run them under node.

   OCR on a crumpled receipt is never perfect, so nothing here writes to the
   pantry. The result only pre-fills a review screen.
═══════════════════════════════════════════════════════════ */

// ── Vocabulary ───────────────────────────────────────────────
// Wider than the Add Food brand picker: a receipt names whatever was bought.
const RECEIPT_BRANDS = [
  'Weruva BFF', 'Weruva', 'Instinct', 'Tiki Cat', 'Wellness CORE', 'Wellness',
  "Hill's Science Diet", "Hill's", 'Purina Pro Plan', 'Purina ONE', 'Fancy Feast',
  'Friskies', 'Sheba', 'Iams', 'Meow Mix', 'Temptations', 'Orijen', 'Acana',
  'Merrick', 'Rawz', 'Ziwi Peak', "Stella & Chewy's", 'Feline Natural',
  'Open Farm', 'Vital Essentials', 'Blue Buffalo', 'Nulo', 'Royal Canin',
  'Smalls', 'Applaws', 'Almo Nature', 'Farmina', 'Dr. Elsey\'s', 'Churu', 'Inaba',
  'Kindfull', 'Solid Gold', 'Nutro', 'Kirkland Signature', 'Koha', 'Fussie Cat', 'Purina',
];

// A parent company printed in front of the real brand ("Purina Fancy Feast").
const PARENT_BRANDS = ['Purina', 'Wellness'];

// Target prints "WET CAT FOOD" and an item number (DPCI) for nearly every can,
// so the number is the only thing that identifies it. Target's pages can't be
// read from another site's JavaScript, so codes come from three places: this
// starter list, codes already saved on the user's foods (storeCodes), and a
// link that opens Target's search for the user to copy the name from.
// Titles are as listed on target.com, 2027-01-01.
const KNOWN_ITEM_CODES = {
  'target:083130013': 'Purina Fancy Feast Classic Paté Gourmet Wet Cat Food Tender Beef & Chicken Feast - 3oz',
  'target:083130203': 'Purina Fancy Feast Gravy Lovers Gourmet Wet Cat Food Chicken & Beef Feast In Grilled Chicken Flavor Gravy - 3oz',
  'target:083130229': 'Sheba Perfect Portions Pate Wet Cat Food - Chicken - 2.64oz',
  'target:083130322': 'Purina Fancy Feast Classic Paté Gourmet Wet Cat Food Tender Turkey Feast Kitten - 3oz',
  'target:083130378': 'IAMS Perfect Portions Healthy Chicken Flavor Pate Kitten Wet Cat Food - 2.6oz',
  'target:083130423': 'Purina Fancy Feast Classic Paté Gourmet Wet Cat Food Tender Liver & Chicken Feast - 3oz',
  'target:083130464': 'Purina Fancy Feast Classic Paté Gourmet Wet Cat Food Tender Beef Feast - 3oz',
  'target:083130465': 'Purina Fancy Feast Classic Paté Gourmet Wet Cat Food Turkey & Giblets Feast - 3oz',
  'target:083130816': 'Purina Fancy Feast Grilled Chicken Flavor Gravy Wet Cat Food - 3oz',
  'target:083131057': 'Purina Fancy Feast Chunky Gourmet Wet Cat Food Chicken Feast - 3oz',
  'target:083131061': 'Purina Fancy Feast Grilled Gourmet Wet Cat Food Beef Feast In Gravy - 3oz',
  'target:083131771': 'Purina Fancy Feast Gravy Lovers Gourmet Wet Cat Food Chicken Feast In Grilled Chicken Flavor Gravy - 3oz',
  'target:083131772': 'Purina Fancy Feast Gravy Lovers Gourmet Wet Cat Food Beef Feast In Roasted Beef Flavor Gravy - 3oz',
  'target:083131950': 'Purina Fancy Feast Grilled Gourmet Wet Cat Food Chicken & Beef Feast In Gravy - 3oz',
  'target:083134563': 'Fancy Feast Tender Chicken Flavor Wet Cat Food - 3.33oz',
  'target:083137592': 'Chicken Pate Recipe for Indoor Cats Wet Cat Food - Kindfull 3oz',
};

const RECEIPT_STORES = [
  ['Chewy', /\bchewy(\.com)?\b(?!'s)/i], ['Petco', /\bpetco\b/i],
  ['PetSmart', /\bpet\s?smart\b/i], ['Amazon', /\bamazon\b/i],
  ['Target', /\btarget\b/i], ['Walmart', /\bwal-?\s?mart\b/i],
  ['Costco', /\bcostco\b/i], ['Whole Foods', /\bwhole foods\b/i],
  ["Trader Joe's", /\btrader joe'?s\b/i], ['Pet Food Express', /\bpet food express\b/i],
  ['Pet Supplies Plus', /\bpet supplies plus\b/i], ['Kroger', /\bkroger\b/i],
  ['Safeway', /\bsafeway\b/i], ['Instacart', /\binstacart\b/i],
];

const FOOD_WORDS = /\b(cat food|pet food|kitten|feline|kibble|p[aâ]t[eé]|in gravy|in broth|wet food|dry food|canned|freeze[- ]dried|cat|cats)\b/i;
const NOT_FOOD_WORDS = /\b(litter|toy|toys|scratcher|scratching|collar|leash|bed|brush|bowl|fountain|carrier|shampoo|flea|tick|harness|catnip|dog|puppy)\b/i;

// Lines that are never a product: totals, payment, addresses, order furniture.
const NOISE = new RegExp([
  String.raw`\b(sub\s?-?total|total|tax|balance|change due|cash|visa|master\s?card|amex|american express|debit|credit|card ending|auth(orization)?( code)?|approved|approval)\b`,
  String.raw`\b(regular price|bag fee|circle card|my target|today\s+help|non retail|questions about)\b`,
  String.raw`^\W*(grocery|home|health and beauty|pets?|household|produce|dairy|frozen|bakery|apparel)\W*$`,
  String.raw`\b(you saved|savings?|discount|coupon|promo(tion)?|rewards?|loyalty|points|member(ship)?|gift card|refund|returns?|return policy|cashier|register|store #|receipt|transaction|trans)\b`,
  String.raw`\b(order(ed)? (#|number|placed|details|summary|date|on)|your orders?|shipping|ship to|shipped|deliver(y|ed)|arriv(es|ing|ed)|track (package|order)|buy (it )?again|write a review|view (item|order|your)|sold by|thank you|thanks for|autoship|payment|billing|invoice|customer|problem with order|items? in (this )?(order|shipment))\b`,
  String.raw`\b(www\.|https?:|\.com\b|tel:|phone)`,
  String.raw`\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}`,
  String.raw`^\d+\s+([a-z.]+\s+){1,3}(st|street|ave|avenue|rd|road|blvd|dr|drive|ln|lane|way|hwy|pkwy)\b\.?`,
  String.raw`,\s*[A-Z]{2}\s+\d{5}\b`,
  String.raw`\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b`,
  String.raw`^\s*\d{1,2}:\d{2}\b`,
].join('|'), 'i');

const PRICE = /(?:\$\s?\d{1,4}[.,]\s?\d{2}|\b\d{1,4}\.\d{2}\b)(?:\s*\/?\s*(?:ea(?:ch)?)\b)?/gi;
const PROTEIN_WORDS = {
  chicken: /\b(chicken|chkn|chk)\b/i, turkey: /\b(turkey|turk)\b/i, duck: /\bduck\b/i, rabbit: /\brabbit\b/i,
  beef: /\bbeef\b/i, tuna: /\b(tuna|ahi|skipjack)\b/i, salmon: /\b(salmon|slmn)\b/i,
  'all other fish': /\b(mackerel|sardines?|whitefish|cod|herring|trout|tilapia|pollock|ocean ?fish|six fish|fish)\b/i,
  shrimp: /\b(shrimp|prawns?)\b/i,
};

// ── Text helpers ─────────────────────────────────────────────
function foldText(s) {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘`]/g, "'").toLowerCase();
}

// Words that appear on every label, so sharing them says nothing.
const COMMON_WORDS = new Set(['the', 'and', 'in', 'of', 'with', 'for', 'a', 'cat', 'cats', 'food', 'grain',
  'free', 'recipe', 'formula', 'natural', 'adult', 'wet', 'dry', 'canned', 'can', 'case', 'pack', 'count', 'oz', 'lb', 'bag', 'gourmet', 'flavor', 'purina']);

function matchTokens(s) {
  const all = foldText(s).replace(/'/g, '').split(/[^a-z0-9]+/).filter(t => t.length > 1 && !/^\d+[a-z]{0,2}$/.test(t));
  const useful = all.filter(t => !COMMON_WORDS.has(t));
  return useful.length ? useful : all;
}

function withinOneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

// Till receipts shorten words ("TURK", "CHKN") and OCR drops letters.
function tokenHit(token, lineTokens) {
  let best = 0;
  for (const t of lineTokens) {
    if (t === token) return 1;
    if (t.length >= 3 && token.startsWith(t)) best = Math.max(best, 0.8);
    else if (token.length >= 5 && t.length >= 5 && withinOneEdit(t, token)) best = Math.max(best, 0.8);
  }
  return best;
}

// Share of tokens that appear in the other list in some form.
function share(tokens, others) {
  if (!tokens.length) return 0;
  return tokens.filter(t => tokenHit(t, others) || others.some(o => tokenHit(o, [t]))).length / tokens.length;
}

function tidyCase(s) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s(&/-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
}

// ── Numbers on a line ────────────────────────────────────────
function findSize(text) {
  // OCR reads "oz" as "0z" often enough to accept both.
  const m = text.match(/(\d+(?:\.\d+)?)\s*-?\s*(?:fl\.?\s*)?(ounces?|[o0]{1,2}z|pounds?|lbs?|kilograms?|kg|grams?|g|ml)\b/i);
  if (!m) return null;
  const u = m[2].toLowerCase();
  const unit = /^(oun|[o0]+z)/.test(u) ? 'oz' : /^(po|lb)/.test(u) ? 'lb' : /^k/.test(u) ? 'kg' : u === 'ml' ? 'ml' : 'g';
  return { num: Number(m[1]), unit, text: m[0] };
}

// Cans per package: "case of 24", "12 ct", "24 pk", "12 x 3 oz".
function findPack(text) {
  const tests = [
    /\b(?:case|pack|box|set|tray|count)\s+of\s+(\d{1,3})\b/i,
    /\b(\d{1,3})\s*-?\s*(?:ct|count|pk|pack|cans|pouches)\b/i,
    /\b(\d{1,3})\s*[x/]\s*(?=\d+(?:\.\d+)?\s*-?\s*[o0]z\b)/i,
  ];
  for (const re of tests) {
    const m = text.match(re);
    if (m && Number(m[1]) > 0) return { count: Number(m[1]), text: m[0] };
  }
  return null;
}

// How many packages were bought.
function findQty(text) {
  const tests = [
    /\b(?:qty|quantity)\s*[:.]?\s*(\d{1,3})\b/i,
    /\b(\d{1,3})\s*@\s*\$?\s*\d/i,
    /\b(\d{1,3})\s*[x×]\s*\$?\s*\d{1,4}\.\d{2}\b/i,
    /^\s*(\d{1,2})\s*[x×]\s+(?=[a-z])/i,
  ];
  for (const re of tests) {
    const m = text.match(re);
    if (m && Number(m[1]) > 0) return { count: Number(m[1]), text: m[0] };
  }
  return null;
}

// A store's own item number: Target's 9-digit DPCI, or a printed UPC.
function itemCode(line) {
  const m = line.match(/\b(\d{3}-\d{2}-\d{4}|\d{11,13}|\d{9})\b/);
  return m ? { text: m[0], digits: m[0].replace(/-/g, '') } : null;
}

// What is left of a line once quantities, prices and item codes are gone.
function productText(line) {
  let s = line;
  const code = itemCode(line);
  if (code) {
    // The name follows the code, and a stray mark or misread tax flag sits
    // alone in its own column after it.
    s = s.slice(s.indexOf(code.text) + code.text.length).replace(PRICE, ' ').replace(/\s{2,}\S{1,2}\s*[-.]?\s*$/, ' ');
  }
  s = s.replace(/\b(?:qty|quantity)\s*[:.]?\s*\d{1,3}\b/gi, ' ')
    .replace(/\b\d{1,3}\s*[@x×]\s*\$?\s*\d{1,4}\.\d{2}\b/gi, ' ')
    .replace(PRICE, ' ')
    .replace(/\bunit [a-z]{2}ice\b/gi, ' ')              // "unit price", or "unit orice"
    .replace(/(?:\s{3,}[^\d\s]{1,2}|\s{6,}\S)\s*$/, ' ')   // the ">" at the right of an app's row
    .replace(/\b\d{6,14}\b/g, ' ')                     // UPC or item number
    .replace(/^\s*\d{1,2}\s*[x×]\s+(?=[a-z])/i, ' ')
    .replace(/[<>|{}[\]~_=*"\\©®™]/g, ' ')
    .replace(/\s+(?:[TFNEXAB]|TX|FS)\s*$/g, ' ')         // till tax flags
    .replace(/\s+/g, ' ').trim();
  return s.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9)'!.]+$/g, '');
}

function hasWords(s) { return /[A-Za-z]{3,}/.test(s); }

// ── Grouping ─────────────────────────────────────────────────
// A till prints one product per line, sometimes with "2 @ 1.99" underneath.
// An order page wraps one long title over several lines and puts quantity and
// price below it. A block therefore takes text until it has seen a price or
// quantity; the next text after that starts a new product.
function groupLines(text, brandList = RECEIPT_BRANDS) {
  const blocks = [];
  let cur = null, lineBreak = false;
  const startsWithBrand = s => {
    const f = foldText(s);
    return brandList.some(b => f.startsWith(foldText(b)));
  };

  // A blank line separates products, unless the reader put one after nearly
  // every line, in which case it would cut titles apart.
  const rawLines = String(text).trim().split(/\r?\n/);
  const blanksMean = rawLines.filter(l => !l.trim()).length < rawLines.length * 0.3;

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) { lineBreak = blanksMean; continue; }

    const words = productText(line);
    const qty = findQty(line);
    const code = itemCode(line);
    const priced = (line.match(PRICE) || []).length > 0;

    // Quantity or price on its own belongs to the product above it.
    if (!hasWords(words)) {
      // The tail of a wrapped title: "case" / "of 12", or a size on its own.
      // Dropping it would turn a case into a single can.
      if (cur && !cur.closed && !qty && !priced && (/^of\s+\d+/i.test(words) || findSize(words) || findPack(words))) {
        cur.parts.push(words);
        continue;
      }
      if (cur && (qty || priced)) { if (qty && !cur.qty) cur.qty = qty.count; cur.closed = true; }
      continue;
    }
    if (NOISE.test(line)) {
      // "Qty: 2  Return by..." still carries this product's quantity.
      if (cur && qty && !cur.qty) cur.qty = qty.count;
      cur = null; lineBreak = false;
      continue;
    }
    if (RECEIPT_STORES.some(([, re]) => re.test(words)) && matchTokens(words).length <= 2) { cur = null; continue; }

    if (!cur || cur.closed || code || lineBreak || cur.parts.length >= 5 || startsWithBrand(words)) {
      cur = { parts: [], qty: null, code: code ? code.digits : null, closed: !!code };
      blocks.push(cur);
    }
    lineBreak = false;
    cur.parts.push(words);
    if (qty && !cur.qty) cur.qty = qty.count;
    if (priced || qty) cur.closed = true;
  }
  return blocks;
}

// ── Reading one product ──────────────────────────────────────
function findBrand(text, brandList) {
  const f = foldText(text);
  const hits = brandList
    .map(b => ({ b, at: f.indexOf(foldText(b)) }))
    .filter(h => h.at !== -1 && !/[a-z0-9]/.test(f[h.at - 1] || ' ') && !/[a-z0-9]/.test(f[h.at + h.b.length] || ' '));
  const parent = h => PARENT_BRANDS.includes(h.b) ? 1 : 0;
  hits.sort((a, b) => parent(a) - parent(b) || a.at - b.at || b.b.length - a.b.length);
  return hits.length ? hits[0] : null;
}

function guessType(text, size) {
  if (/\b(dry (cat |kitten )?food|kibble)\b/i.test(text)) return 'dry';
  if (/\bfreeze[- ]?dried\b/i.test(text)) return 'freeze dried';
  if (/\b(wet|canned|cans?|pouch(es)?|pate|gravy|broth|stew|mousse|minced|aspic)\b/i.test(foldText(text))) return 'wet';
  if (/\braw\b/i.test(text)) return 'raw';
  if (/\bdry\b/i.test(text)) return 'dry';
  if (size && (size.unit === 'lb' || size.unit === 'kg')) return 'dry';
  return '';
}

function sameSize(size, food) {
  if (!size || !Number(food.sizeNum)) return true;      // nothing to disagree about
  const grams = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };
  const a = grams[size.unit], b = grams[food.sizeUnit];
  if (!a || !b) return size.unit === food.sizeUnit && size.num === Number(food.sizeNum);
  const x = size.num * a, y = Number(food.sizeNum) * b;
  return Math.abs(x - y) / Math.max(x, y) < 0.05;
}

const FLAVORS = ['chicken', 'beef', 'turkey', 'liver', 'giblets', 'duck', 'rabbit', 'tuna', 'salmon', 'shrimp',
  'fish', 'whitefish', 'mackerel', 'sardine', 'lamb', 'venison', 'crab', 'kitten'];
function flavorsIn(text) {
  const t = foldText(text).split(/[^a-z]+/);
  return FLAVORS.filter(f => t.includes(f) || t.includes(f + 's')).join();
}

// The pantry food a line refers to. Adding stock to the wrong food is worse
// than asking, so this is strict: a different size or flavor is a different
// food, one name must fully contain the other (two lines of the same brand
// share most of their words), and a tie is reported rather than guessed.
function matchFood(text, size, foods) {
  const line = matchTokens(text);
  const lineFlavors = flavorsIn(text);
  const scored = [];
  for (const food of foods) {
    if (!sameSize(size, food)) continue;
    const foodFlavors = flavorsIn(food.name);
    if (lineFlavors && foodFlavors && lineFlavors !== foodFlavors) continue;
    const brandTokens = matchTokens(food.brand), nameTokens = matchTokens(food.name);
    if (share(brandTokens, line) < 0.5) continue;
    const named = share(nameTokens, line);
    const rest = line.filter(t => !tokenHit(t, brandTokens) && !brandTokens.some(b => tokenHit(b, [t])));
    const covered = share(rest, nameTokens);
    if (named === 1 || (covered === 1 && named >= 0.4)) scored.push({ id: food.id, score: named + covered });
  }
  scored.sort((a, b) => b.score - a.score);
  if (!scored.length) return { foodId: null, ambiguous: false };
  if (scored[1] && scored[0].score - scored[1].score < 0.05) return { foodId: null, ambiguous: true };
  return { foodId: scored[0].id, ambiguous: false };
}

function readProduct(block, foods, brandList, store = '') {
  const printed = block.parts.join(' ').replace(/\s+/g, ' ');
  const code = block.code ? `${(store || 'store').toLowerCase()}:${block.code}` : null;
  const owner = code && foods.find(f => (f.storeCodes || []).includes(code));
  const title = code && KNOWN_ITEM_CODES[code];
  const text = title || printed;
  const size = findSize(text);
  const pack = findPack(text);
  const hit = findBrand(text, brandList);
  const { foodId, ambiguous } = owner ? { foodId: owner.id, ambiguous: false } : matchFood(text, size, foods);

  let name = text;
  let brand = '';
  if (hit) {
    brand = hit.b;
    for (const b of [hit.b, ...PARENT_BRANDS]) {
      name = name.replace(new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'gi'), ' ');
    }
  }
  if (pack) name = name.replace(pack.text, ' ');
  if (size) name = name.replace(size.text, ' ');
  name = name.replace(/\b(?:(?:canned|wet|dry)\s+)?(?:cat|kitten|pet)\s+food\b/gi, ' ')
    .replace(/\(\s*\)/g, ' ').replace(/(\s-)+(?=\s*(-|$))/g, ' ').replace(/^\s*-/, ' ').replace(/\s+([,.)])/g, '$1').replace(/([,.]\s*){2,}/g, ', ')
    .replace(/\s+/g, ' ').replace(/^[\s,.&-]+|[\s,&(-]+$/g, '')
    .replace(/,?\s+(?:cans?|bags?|pouch(?:es)?)$/i, '');

  const proteins = Object.keys(PROTEIN_WORDS).filter(k => PROTEIN_WORDS[k].test(text));
  const bought = block.qty || 1;
  const perPack = pack ? pack.count : 1;
  const isFood = !!owner || !NOT_FOOD_WORDS.test(text) && !!(foodId || ambiguous || hit || FOOD_WORDS.test(foldText(text)));

  return {
    text: printed, code, isFood, priced: block.closed, foodId, ambiguous, brand, name: tidyCase(name),
    sizeNum: size ? size.num : null, sizeUnit: size ? size.unit : 'oz',
    type: guessType(text, size), proteins,
    bought, perPack, units: bought * perPack,
  };
}

/**
 * Turns receipt text into { store, items, others }.
 * `items` look like cat food and go straight to review; `others` is every other
 * product-like line, so a misread food can be rescued instead of vanishing.
 */
function parseReceipt(text, foods = []) {
  const own = foods.map(f => f.brand).filter(b => b && b.length > 2);
  const brandList = [...new Set([...own, ...RECEIPT_BRANDS])];
  const store = (RECEIPT_STORES.find(([, re]) => re.test(text)) || [''])[0];
  const products = [];
  for (const block of groupLines(text, brandList)) {
    const p = readProduct(block, foods, brandList, store);
    // A till rings up six identical cans as six identical lines.
    const same = p.code && products.find(x => x.code === p.code);
    if (same) { same.bought += p.bought; same.units += p.units; }
    else products.push(p);
  }
  return { store, items: products.filter(p => p.isFood), others: products.filter(p => !p.isFood && p.priced) };
}

// The same product in two images. Names must agree word for word (allowing for
// misreads) in both directions, plus size and flavor.
function sameProduct(a, b) {
  if (a.code && b.code) return a.code === b.code;
  if (a.foodId && b.foodId) return a.foodId === b.foodId;
  if (!a.brand || a.brand !== b.brand) return false;
  if (a.sizeNum && b.sizeNum && !sameSize({ num: a.sizeNum, unit: a.sizeUnit }, b)) return false;
  if (flavorsIn(a.name) !== flavorsIn(b.name)) return false;
  const x = matchTokens(a.name), y = matchTokens(b.name);
  return share(x, y) === 1 && share(y, x) === 1;
}

// An item sliced by the edge of a screenshot, whose whole self is in another.
function isFragmentOf(part, whole) {
  if (part.code || part.foodId || (part.brand && part.sizeNum && part.name)) return false;
  if (part.brand && part.brand !== whole.brand) return false;
  if (part.sizeNum && !sameSize({ num: part.sizeNum, unit: part.sizeUnit }, whole)) return false;
  return share(matchTokens(part.text).filter(t => !COMMON_WORDS.has(t)), matchTokens(whole.text)) === 1
    || !matchTokens(part.name).some(t => !COMMON_WORDS.has(t));
}

/**
 * Combines the results of several images. Scrolling screenshots overlap, so a
 * product seen in more than one image is one purchase: it keeps the larger
 * count, and `seenIn` lets the review screen say so. Repeats within a single
 * image are left alone, because there they are real. Cut-off pieces move to
 * `others` rather than being dropped, in case the whole item was never captured.
 */
function mergeReceipts(results) {
  const items = [], others = [];
  results.forEach((r, image) => {
    for (const item of r.items) {
      const twin = items.find(x => !x.images.has(image) && sameProduct(x, item));
      if (!twin) { items.push({ ...item, images: new Set([image]) }); continue; }
      twin.images.add(image);
      const keep = twin.units >= item.units ? twin : item;
      const size = twin.sizeNum ? twin : item;
      Object.assign(twin, {
        bought: keep.bought, perPack: keep.perPack, units: keep.units,
        sizeNum: size.sizeNum, sizeUnit: size.sizeUnit, type: twin.type || item.type,
      });
    }
    others.push(...r.others);
  });
  const whole = [];
  for (const item of items) {
    const cut = items.some(x => x !== item && [...x.images].some(i => !item.images.has(i)) && isFragmentOf(item, x));
    if (cut) others.push(item);
    else whole.push({ ...item, seenIn: item.images.size });
  }
  const seen = new Set();
  return {
    store: results.map(r => r.store).find(Boolean) || '',
    items: whole,
    others: others.filter(o => !seen.has(o.text) && seen.add(o.text)),
  };
}

/** Reads one product title, such as a name pasted from a store's website. */
function parseProductTitle(title, foods = []) {
  const brandList = [...new Set([...foods.map(f => f.brand).filter(b => b && b.length > 2), ...RECEIPT_BRANDS])];
  return readProduct({ parts: [String(title).replace(/[<>"™®©]/g, ' ')], qty: null, code: null }, foods, brandList);
}

/** Where to look an item number up, or null if the store has no such search. */
function itemLookupUrl(code) {
  const m = /^target:(\d{3})(\d{2})(\d{4})$/.exec(code || '');
  return m ? `https://www.target.com/s?searchTerm=${m[1]}-${m[2]}-${m[3]}` : null;
}

// ── OCR ──────────────────────────────────────────────────────
// Loaded on demand, like the barcode scanner: several megabytes that only
// matter once someone scans a receipt.
const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
let _tesseractLoad = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  if (!_tesseractLoad) {
    _tesseractLoad = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = TESSERACT_URL;
      s.onload = resolve;
      s.onerror = () => { _tesseractLoad = null; s.remove(); reject(new Error('Could not load the text reader')); };
      document.head.appendChild(s);
    });
  }
  return _tesseractLoad;
}

// Finds the sheet of paper in a photo: the largest bright patch on a darker
// background. Returns null for screenshots and for photos with no clear edge.
function findPaper(img, w, h) {
  const gw = 200, gh = Math.max(1, Math.round(h * gw / w));
  const c = document.createElement('canvas');
  c.width = gw; c.height = gh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, gw, gh);
  const d = ctx.getImageData(0, 0, gw, gh).data;
  const n = gw * gh, grey = new Uint8Array(n), hist = new Array(256).fill(0);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    grey[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    hist[grey[i]]++; sum += grey[i];
  }
  // Otsu: the brightness that best separates paper from table.
  let cut = 128, best = 0, below = 0, belowSum = 0;
  for (let i = 0; i < 256; i++) {
    below += hist[i]; belowSum += i * hist[i];
    if (!below || below === n) continue;
    const spread = below * (n - below) * (belowSum / below - (sum - belowSum) / (n - below)) ** 2;
    if (spread > best) { best = spread; cut = i; }
  }
  const seen = new Uint8Array(n);
  let paper = null;
  for (let k = 0; k < n; k++) {
    if (seen[k] || grey[k] <= cut) continue;
    const stack = [k], box = { x0: gw, x1: 0, y0: gh, y1: 0, size: 0 };
    seen[k] = 1;
    while (stack.length) {
      const q = stack.pop(), x = q % gw, y = (q - x) / gw;
      box.size++;
      box.x0 = Math.min(box.x0, x); box.x1 = Math.max(box.x1, x);
      box.y0 = Math.min(box.y0, y); box.y1 = Math.max(box.y1, y);
      for (const r of [x > 0 ? q - 1 : -1, x < gw - 1 ? q + 1 : -1, q - gw, q + gw]) {
        if (r >= 0 && r < n && !seen[r] && grey[r] > cut) { seen[r] = 1; stack.push(r); }
      }
    }
    if (!paper || box.size > paper.size) paper = box;
  }
  if (!paper) return null;
  const bw = paper.x1 - paper.x0 + 1, bh = paper.y1 - paper.y0 + 1;
  if (paper.size < n * 0.15 || paper.size < bw * bh * 0.5 || bw * bh > n * 0.75) return null;
  const k = w / gw;
  const x = Math.floor(paper.x0 * k), y = Math.floor(paper.y0 * k);
  return { x, y, w: Math.min(w - x, Math.ceil(bw * k)), h: Math.min(h - y, Math.ceil(bh * k)) };
}

// Crops to the paper, then sizes the text to what Tesseract reads best. On a
// real receipt photo this took it from 5 of 22 item numbers to all 22. Dark
// mode screenshots are inverted, since it expects dark text on light.
async function prepareReceiptImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    const paper = findPaper(img, w, h);
    const from = paper || { x: 0, y: 0, w, h };
    const wanted = paper ? 1800 : Math.max(1800, Math.min(from.w, 2400));
    const scale = Math.min(wanted / from.w, 3, 8000 / from.h, Math.sqrt(15e6 / (from.w * from.h)));  // iOS caps canvas area
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(from.w * scale));
    canvas.height = Math.max(1, Math.round(from.h * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, from.x, from.y, from.w, from.h, 0, 0, canvas.width, canvas.height);

    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = data.data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) {
      const grey = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
      px[i] = px[i + 1] = px[i + 2] = grey;
      sum += grey;
    }
    if (!paper && sum / (px.length / 4) < 90) {
      for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 255 - px[i];
    }
    ctx.putImageData(data, 0, 0);
    return { canvas, paper: !!paper };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Shopping apps put a picture beside each title, and the words printed on the
// package get mixed into the name. Finds where the real text column starts:
// the left edge most lines share. Returns 0 when there is nothing beside it.
function textColumnLeft(blocks, width) {
  const lines = (blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines).filter(l => l.words.length);
  const near = width * 0.012;
  const starts = lines.flatMap(l => l.words.filter((w, i) =>
    w.confidence > 70 && (!i || w.bbox.x0 - l.words[i - 1].bbox.x1 > near)).map(w => w.bbox.x0));
  let left = 0, most = 0;
  for (const x of starts) {
    const n = starts.filter(s => Math.abs(s - x) < near).length;
    if (n > most) { most = n; left = x; }
  }
  if (most < 4 || left < width * 0.12) return 0;
  // A price or quantity out there means that side is not just pictures.
  const needed = lines.some(l => {
    const beside = l.words.filter(w => w.bbox.x1 < left - near).map(w => w.text).join(' ');
    return beside.match(PRICE) || findQty(beside);
  });
  return needed ? 0 : Math.max(0, Math.round(left - near));
}

/** Reads image files in order. onProgress gets 0 to 1 across all of them. */
async function readReceiptImages(files, onProgress = () => {}) {
  await loadTesseract();
  let done = 0;
  const worker = await Tesseract.createWorker('eng', 1, {
    logger: m => { if (m.status === 'recognizing text') onProgress((done + m.progress) / files.length); },
  });
  try {
    // 6 = one block of text, which keeps a price on the same line as its
    // product. The default splits receipts into a names column and a prices column.
    await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    const texts = [];
    for (const file of files) {
      const { canvas, paper } = await prepareReceiptImage(file);
      let { data } = await worker.recognize(canvas, {}, { text: true, blocks: !paper });
      const left = paper ? 0 : textColumnLeft(data.blocks, canvas.width);
      if (left) {
        const rectangle = { left, top: 0, width: canvas.width - left, height: canvas.height };
        const whole = data.text;
        ({ data } = await worker.recognize(canvas, { rectangle }));
        // The store's logo may sit outside the column.
        const store = RECEIPT_STORES.find(([, re]) => re.test(whole));
        if (store) data.text = `${store[0]}\n${data.text}`;
      }
      texts.push(data.text);
      done++;
    }
    return texts;
  } finally {
    await worker.terminate();
  }
}

if (typeof module !== 'undefined') module.exports = { parseReceipt, mergeReceipts, parseProductTitle, itemLookupUrl };
