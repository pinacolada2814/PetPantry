// The Log a Meal form, shared by the Meals page and the pantry's Log Food
// button. Load after app.js. The page must define onMealSaved(), which runs
// after a meal is saved so the page can refresh what it shows.

document.body.insertAdjacentHTML('beforeend', `
<div class="modal-backdrop" id="mealModal">
<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mealModalTitle">
  <div class="modal-header">
    <h2 id="mealModalTitle">🐱 Log a Meal</h2>
    <button class="modal-close" onclick="closeModal('mealModal')" aria-label="Close">✕</button>
  </div>
  <input type="hidden" id="editMealId"/>

  <div class="form-group">
    <label for="mDate">Date &amp; Time <span class="req">*</span></label>
    <input id="mDate" type="datetime-local" class="form-control"/>
  </div>

  <div class="form-group">
    <label for="mPet">Pet <span class="req">*</span></label>
    <select id="mPet" class="form-control">
      <option value="">Select pet</option>
    </select>
    <p class="form-hint" id="mPetHint"></p>
  </div>

  <div class="form-group">
    <label for="mFoodSearch">Food <span class="req">*</span></label>
    <input id="mFoodSearch" class="form-control" placeholder="Type to search food…" oninput="renderFoodSuggestionsDebounced()"/>
    <div id="mFoodSuggestions" style="margin-top:.35rem"></div>
    <input type="hidden" id="mFoodInvId"/>
    <p class="form-hint" id="mFoodSelected" style="color:var(--primary);font-weight:700"></p>
    <label class="checkbox-row" for="mLogOnly">
      <input type="checkbox" id="mLogOnly" onchange="setLogOnly(this.checked)"/>
      <span>Not tracking this in my pantry</span>
    </label>
    <p class="form-hint" id="mLogOnlyHint" style="display:none">Type anything you fed- a vet sample, food at a friend's house, a bag you don't count. Nothing is deducted from your inventory.</p>
  </div>

  <div class="form-row">
    <div class="form-group">
      <label for="mSize" id="mSizeLabel">Serving Size</label>
      <select id="mSize" class="form-control" onchange="syncSizeHint()" aria-describedby="mSizeHint">
        <option value="">Select a food first</option>
      </select>
      <label for="mSizeText" id="mSizeTextLabel" style="display:none">Serving Size</label>
      <input id="mSizeText" class="form-control" style="display:none" placeholder="e.g. 3 oz"/>
    </div>
    <div class="form-group">
      <label for="mAmount">Amount <span class="req">*</span></label>
      <input id="mAmount" type="number" min="0" step="any" class="form-control" placeholder="1"/>
    </div>
  </div>
  <p class="form-hint" id="mSizeHint" style="margin-top:-.5rem;margin-bottom:1rem"></p>

  <fieldset class="form-group">
    <legend class="form-legend">Cat Rating</legend>
    <div class="multi-chip-wrap" id="ratingChips">
      <button type="button" class="multi-chip" data-val="1" aria-pressed="false" onclick="selectRating(this)">⭐ 1</button>
      <button type="button" class="multi-chip" data-val="2" aria-pressed="false" onclick="selectRating(this)">⭐ 2</button>
      <button type="button" class="multi-chip" data-val="3" aria-pressed="false" onclick="selectRating(this)">⭐ 3</button>
      <button type="button" class="multi-chip" data-val="4" aria-pressed="false" onclick="selectRating(this)">⭐ 4</button>
      <button type="button" class="multi-chip" data-val="5" aria-pressed="false" onclick="selectRating(this)">⭐ 5</button>
    </div>
  </fieldset>

  <div class="form-group">
    <label for="mNote">Notes</label>
    <textarea id="mNote" class="form-control" rows="2" placeholder="Anything to note…"></textarea>
  </div>

  <div class="modal-footer">
    <button class="btn btn-ghost" onclick="closeModal('mealModal')">Cancel</button>
    <button class="btn btn-accent" id="mealSaveBtn" onclick="saveMeal()">Log Meal 🐾</button>
  </div>
</div>
</div>`);
// app.js wires backdrop clicks at load, before this modal exists.
document.getElementById('mealModal').addEventListener('click', e => {
  if (e.target.id === 'mealModal') closeModal('mealModal');
});

let _mRating  = null;
let _selectedInv = null;
let _logOnly  = false;
const renderFoodSuggestionsDebounced = debounce(renderFoodSuggestions, 200);

// ── Log-only mode ─────────────────────────────────────────────
// Feeding away from home, a vet sample, a bag the household doesn't count:
// the meal still belongs in the diary, but there is no inventory row to
// deduct from. The schema has always allowed a null inventoryTableId- this
// is the UI for it, and the Food field becomes plain text.
function setLogOnly(on) {
  _logOnly = on;
  const search   = document.getElementById('mFoodSearch');
  const sizeSel  = document.getElementById('mSize');
  const sizeText = document.getElementById('mSizeText');

  document.getElementById('mFoodSuggestions').innerHTML = '';
  document.getElementById('mLogOnlyHint').style.display = on ? '' : 'none';

  if (on) {
    // Drop any pantry selection so nothing is deducted for this entry.
    document.getElementById('mFoodInvId').value = '';
    document.getElementById('mFoodSelected').textContent = '';
    _selectedInv = null;
    search.placeholder = "e.g. Vet sample, food at a friend's";
    sizeText.value = sizeSel.value || '';
  } else {
    search.placeholder = 'Type to search food…';
  }

  // Serving size can't be derived from a food that isn't in the pantry, so
  // the picker swaps for a free-text field (each with its own label).
  sizeSel.style.display  = on ? 'none' : '';
  sizeText.style.display = on ? '' : 'none';
  document.getElementById('mSizeLabel').style.display     = on ? 'none' : '';
  document.getElementById('mSizeTextLabel').style.display = on ? '' : 'none';
  syncSizeHint();
}

// ── Open meal modal ───────────────────────────────────────────
// Pass a food id to open with that food already picked, as the pantry does.
async function openMealModal(foodId = null) {
  const pets = await Store.list('pets');
  const petSel = document.getElementById('mPet');
  petSel.innerHTML = '<option value="">Select pet</option>';

  if (!pets.length) {
    document.getElementById('mPetHint').innerHTML =
      '<a href="pets.html">Please add your pet profile first →</a>';
  } else {
    document.getElementById('mPetHint').textContent='';
    pets.forEach(p=>{ const o=document.createElement('option'); o.value=p.id; o.textContent=p.name; petSel.appendChild(o); });
    if (pets.length===1) petSel.value=pets[0].id;
  }

  document.getElementById('editMealId').value = '';
  document.getElementById('mealModalTitle').textContent = '🐱 Log a Meal';
  document.getElementById('mealSaveBtn').textContent = 'Log Meal 🐾';
  document.getElementById('mDate').value   = nowISO();
  document.getElementById('mFoodSearch').value = '';
  document.getElementById('mFoodSuggestions').innerHTML='';
  document.getElementById('mFoodInvId').value='';
  document.getElementById('mFoodSelected').textContent='';
  document.getElementById('mAmount').value='1';
  document.getElementById('mSize').innerHTML = '<option value="">Select a food first</option>';
  document.getElementById('mSizeHint').textContent = '';
  document.getElementById('mNote').value='';
  document.getElementById('mSizeText').value='';
  document.getElementById('mLogOnly').checked = false;
  setLogOnly(false);
  _mRating=null; _selectedInv=null; _lastMatches=[];
  document.querySelectorAll('#ratingChips .multi-chip').forEach(c=>{ c.classList.remove('sel'); c.setAttribute('aria-pressed','false'); });
  if (foodId) await preselectFood(foodId);
  openModal('mealModal');
}

// ── Edit existing meal ──────────────────────────────────────────
async function editMeal(id) {
  const log = (await Store.list('meal_logs')).find(l=>l.id===id);
  if (!log) return;

  const pets = await Store.list('pets');
  const petSel = document.getElementById('mPet');
  petSel.innerHTML = '<option value="">Select pet</option>';
  if (!pets.length) {
    document.getElementById('mPetHint').innerHTML =
      '<a href="pets.html">Please add your pet profile first →</a>';
  } else {
    document.getElementById('mPetHint').textContent='';
    pets.forEach(p=>{ const o=document.createElement('option'); o.value=p.id; o.textContent=p.name; petSel.appendChild(o); });
  }
  petSel.value = log.petId || '';

  document.getElementById('editMealId').value = id;
  document.getElementById('mealModalTitle').textContent = '✏️ Edit Meal';
  document.getElementById('mealSaveBtn').textContent = 'Save Changes';

  document.getElementById('mDate').value = log.dateTime ? toLocalInputValue(log.dateTime) : nowISO();
  document.getElementById('mFoodSearch').value = log.foodLabel || '';
  document.getElementById('mFoodSuggestions').innerHTML = '';
  document.getElementById('mFoodInvId').value = log.inventoryTableId || '';
  document.getElementById('mFoodSelected').textContent = log.foodLabel ? '✓ '+log.foodLabel : '';
  document.getElementById('mAmount').value = log.amount ?? '1';
  document.getElementById('mNote').value = log.note || '';

  const sizeSel = document.getElementById('mSize');
  sizeSel.innerHTML = log.size ? sizeOption(log.size) : '<option value="">No size</option>';

  _mRating = log.catRating || null;
  document.querySelectorAll('#ratingChips .multi-chip').forEach(c=>{
    const sel = c.dataset.val === String(log.catRating);
    c.classList.toggle('sel', sel);
    c.setAttribute('aria-pressed', sel ? 'true' : 'false');
  });
  _lastMatches = [];

  // No inventory row behind the log means it was logged without pantry
  // tracking- reopen it that way so saving doesn't silently change its mode.
  // The saved foodLabel carries over either way, so nothing is lost.
  const logOnly = !log.inventoryTableId;
  document.getElementById('mLogOnly').checked = logOnly;
  setLogOnly(logOnly);
  if (logOnly) {
    document.getElementById('mSizeText').value = log.size || '';
    _selectedInv = null;
  } else {
    _selectedInv = { invId: log.inventoryTableId, label: log.foodLabel||'', foodId: null, food: null };
    const inv = (await Store.list('inventory')).find(i=>i.id===log.inventoryTableId);
    if (inv) {
      _selectedInv.food = (await Store.list('food_items')).find(f=>f.id===inv.foodItemId) || null;
      _selectedInv.foodId = _selectedInv.food?.id || null;
    }
  }
  syncSizeHint();

  openModal('mealModal');
}

let _lastMatches = [];

async function renderFoodSuggestions() {
  if (_logOnly) { document.getElementById('mFoodSuggestions').innerHTML = ''; return; }
  const q = document.getElementById('mFoodSearch').value.toLowerCase();
  const [foods, allInvs] = await Promise.all([Store.list('food_items'), Store.list('inventory')]);
  const invs = allInvs.filter(i=>
    (i.inventoryNumber===null || i.inventoryNumber==='' || Number(i.inventoryNumber)>0));

  const el = document.getElementById('mFoodSuggestions');
  if (!q) { el.innerHTML=''; return; }

  const matches = [];
  foods.forEach(food=>{
    if (!((food.brand+' '+food.name).toLowerCase().includes(q))) return;
    const foodInvs = invs.filter(i=>i.foodItemId===food.id);
    foodInvs.forEach(inv=>{
      matches.push({food,inv});
    });
    if (!foodInvs.length) matches.push({food,inv:null});
  });

  _lastMatches = matches;

  if (!matches.length) { el.innerHTML='<p style="font-size:.8rem;color:var(--text-muted)">No matching food found.</p>'; return; }
  el.innerHTML = matches.slice(0,8).map((m,i)=>{
    const expStr = m.inv?.expirationDate ? ` · Exp ${fmtDate(m.inv.expirationDate)}` : '';
    const qtyStr = m.inv?.inventoryNumber!=null ? ` · ${fmtQty(m.inv.inventoryNumber)} units` : '';
    return `<button class="btn btn-ghost btn-full" style="justify-content:flex-start;margin-bottom:.3rem;font-size:.82rem"
      onclick="selectFood(${i})">${m.food.brand}- ${m.food.name}<span style="margin-left:auto;color:var(--text-muted)">${expStr}${qtyStr}</span></button>`;
  }).join('');
}

function selectFood(matchIdx) { applyFood(_lastMatches[matchIdx]); }

// Picks a food without searching. Stock comes off the entry that expires
// first, leaving expired entries until there is nothing else.
async function preselectFood(foodId) {
  const [foods, invs] = await Promise.all([Store.list('food_items'), Store.list('inventory')]);
  const food = foods.find(f=>f.id===foodId);
  if (!food) return;
  const expired = i => expClass(i.expirationDate) === 'past';
  const inv = invs
    .filter(i=>i.foodItemId===foodId &&
      (i.inventoryNumber===null || i.inventoryNumber==='' || Number(i.inventoryNumber)>0))
    .sort((a,b)=> expired(a)-expired(b) ||
      (a.expirationDate||'9999').localeCompare(b.expirationDate||'9999'))[0] || null;
  applyFood({food, inv});

  // Nobody chose the entry by hand, so say which one it is.
  const detail = !inv ? "none in stock, so nothing will be deducted"
    : inv.expirationDate ? `${expired(inv) ? 'expired' : 'expires'} ${fmtDate(inv.expirationDate)}` : '';
  if (detail) document.getElementById('mFoodSelected').textContent += ` (${detail})`;
}

function applyFood(m) {
  const label = `${m.food.brand} ${m.food.name}`;
  _selectedInv = {invId: m.inv?.id||'', label, foodId: m.food.id, food: m.food};
  document.getElementById('mFoodInvId').value   = _selectedInv.invId;
  document.getElementById('mFoodSelected').textContent = '✓ '+label;
  document.getElementById('mFoodSearch').value  = label;
  document.getElementById('mFoodSuggestions').innerHTML='';

  // Dry food is fed by the scoop, so it leads (and is preselected) for dry
  // food- no extra tap at feeding time. The whole-pack size stays available.
  const sizes = [];
  if (m.food.type === 'dry') sizes.push(SCOOP);
  if (m.food.sizeNum) sizes.push(`${m.food.sizeNum} ${m.food.sizeUnit}`);
  document.getElementById('mSize').innerHTML = sizes.length
    ? sizes.map(sizeOption).join('')
    : '<option value="">No size</option>';
  syncSizeHint();
}

function sizeOption(val) {
  return `<option value="${val}">${val === SCOOP ? 'Scoop(s)' : val}</option>`;
}

// Says what a scoop meal will do to stock, since it depends on whether the
// food has a scoop weight- otherwise an unchanged count reads as a bug.
function syncSizeHint() {
  const hint = document.getElementById('mSizeHint');
  const food = _selectedInv?.food;
  if (_logOnly || document.getElementById('mSize').value !== SCOOP || !food) { hint.textContent = ''; return; }
  hint.textContent = scoopFraction(food) !== null
    ? `One scoop is about ${food.scoopSize} ${food.scoopUnit || food.sizeUnit}, taken off your stock as part of a ${food.sizeNum} ${food.sizeUnit} bag.`
    : 'No scoop weight set for this food, so scoop meals won\'t change your stock. Add one with Edit on the food card.';
}

// What a log took off its inventory row. Older logs predate the deducted
// field and always took exactly `amount`.
function deductedBy(log) {
  return log.deducted !== null && log.deducted !== undefined ? Number(log.deducted) : Number(log.amount||0);
}

function selectRating(el) {
  _mRating = el.dataset.val;
  document.querySelectorAll('#ratingChips .multi-chip').forEach(c=>{ c.classList.remove('sel'); c.setAttribute('aria-pressed','false'); });
  el.classList.add('sel');
  el.setAttribute('aria-pressed','true');
}

async function saveMeal() {
  const dateTLocal = document.getElementById('mDate').value;
  const dateT  = dateTLocal ? new Date(dateTLocal).toISOString() : '';
  const petId  = document.getElementById('mPet').value;
  const amount = document.getElementById('mAmount').value;
  const note   = document.getElementById('mNote').value.trim();
  const editId = document.getElementById('editMealId').value;

  // In log-only mode the food is whatever the user typed and there is no
  // inventory row, so nothing downstream deducts.
  const invId = _logOnly ? '' : document.getElementById('mFoodInvId').value;
  const size  = _logOnly
    ? document.getElementById('mSizeText').value.trim()
    : document.getElementById('mSize').value;

  if (!dateT||!petId||!amount) { toast('Please fill required fields','danger'); return; }

  let foodLabel;
  if (_logOnly) {
    foodLabel = document.getElementById('mFoodSearch').value.trim();
    if (!foodLabel) { toast('Please enter what you fed','danger'); return; }
  } else {
    if (!_selectedInv) { toast('Please select a food item','danger'); return; }
    foodLabel = _selectedInv.label;
  }

  if (editId) {
    // reverse whatever this log previously deducted, before applying the new deduction below
    const oldLog = (await Store.list('meal_logs')).find(l=>l.id===editId);
    if (oldLog && oldLog.inventoryTableId) {
      const oldInv = (await Store.list('inventory')).find(i=>i.id===oldLog.inventoryTableId);
      if (oldInv && oldInv.inventoryNumber!==null && oldInv.inventoryNumber!=='') {
        await Store.update('inventory', oldLog.inventoryTableId, { inventoryNumber: roundQty(Number(oldInv.inventoryNumber) + deductedBy(oldLog)) });
      }
    }
  }

  // Work out the deduction before writing the log, so the log records what
  // it actually took: a scoop is a fraction of a bag, and a deduction is
  // clamped at zero stock. Edit and delete give back exactly this figure.
  let deducted = 0;
  let inv = null;
  if (invId) {
    const [invs, foods] = await Promise.all([Store.list('inventory'), Store.list('food_items')]);
    inv = invs.find(i=>i.id===invId);
    if (inv && inv.inventoryNumber!==null && inv.inventoryNumber!=='') {
      const food = foods.find(f=>f.id===inv.foodItemId);
      deducted = roundQty(Math.min(Number(inv.inventoryNumber), servingDeduction(food, size, amount)));
    } else {
      inv = null;
    }
  }

  const fields = {
    dateTime: dateT, petId,
    inventoryTableId: invId||null,
    foodLabel,
    size, amount: Number(amount), deducted, catRating: _mRating, note
  };
  if (editId) await Store.update('meal_logs', editId, fields);
  else await Store.insert('meal_logs', { ...fields, createdDate: new Date().toISOString() });

  if (inv && deducted > 0) {
    await Store.update('inventory', invId, { inventoryNumber: roundQty(Number(inv.inventoryNumber) - deducted) });
  }

  closeModal('mealModal');
  toast(editId ? 'Meal updated!' : 'Meal logged! 🐾','success');
  await onMealSaved();
}
