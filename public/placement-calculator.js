export const fields = [
  ['traffic', 'Estimated daily foot traffic', 0, null, '1'],
  ['days', 'Operating days per week', 0, 7, '1'],
  ['rate', 'Estimated purchase rate (%)', 0, 100, 'any'],
  ['price', 'Average selling price ($)', 0, null, 'any'],
  ['cost', 'Average product cost ($)', 0, null, 'any'],
  ['commission', 'Host commission (%)', 0, 100, 'any'],
  ['travel', 'Weekly travel costs ($)', 0, null, 'any'],
];
export function calculate(entry) {
  const values = {};
  for (const [key, , min, max, step] of fields) {
    const raw = entry[key];
    if (raw === null || raw === undefined || (typeof raw !== 'string' && typeof raw !== 'number') || String(raw).trim() === '') return null;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < min || (max !== null && value > max) || (step === '1' && !Number.isInteger(value))) return null;
    values[key] = value;
  }
  const units = values.traffic * values.days * values.rate / 100;
  const revenue = units * values.price;
  const productCosts = units * values.cost;
  const commissionCost = revenue * values.commission / 100;
  const contribution = revenue - productCosts - commissionCost - values.travel;
  const result = { units, margin: values.price - values.cost, revenue, productCosts, commissionCost, travel: values.travel, contribution };
  return Object.values(result).every(Number.isFinite) ? result : null;
}
const currency = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'});
const money = value => currency.format(Object.is(value, -0) ? 0 : value);
const backupFormat = 'vending-scout-placement';
const normalizeName = name => name.trim().replace(/\s+/g, ' ').toLowerCase();

function scenarioKey(entry) {
  return JSON.stringify([
    Boolean(entry.fictional), normalizeName(entry.name),
    ...fields.map(([key]) => String(entry[key] ?? '').trim() === '' ? null : Number(entry[key])),
  ]);
}

export function duplicateHostIds(entries) {
  const seen = new Set();
  return new Set(entries.filter(entry => {
    if (entry.fictional || !entry.name.trim() || !calculate(entry)) return false;
    const key = scenarioKey(entry);
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  }).map(entry => entry.id));
}

export function highestIds(entries) {
  const duplicates = duplicateHostIds(entries);
  const valid = entries.filter(entry => entry.name.trim() && !duplicates.has(entry.id))
    .map(entry => ({id:entry.id, result:calculate(entry)})).filter(({result}) => result);
  if (!valid.length) return [];
  const best = money(valid.reduce((max, {result}) => Math.max(max, result.contribution), -Infinity));
  return valid.filter(({result}) => money(result.contribution) === best).map(({id}) => id);
}

export function fictionalExamples() {
  return [
    {id: crypto.randomUUID(), example:'a', name: 'Fictional Host A', fictional: true, traffic:100, days:5, rate:10, price:2, cost:0.8, commission:10, travel:10},
    {id: crypto.randomUUID(), example:'b', name: 'Fictional Host B', fictional: true, traffic:100, days:5, rate:10, price:2, cost:0.8, commission:15, travel:10},
  ];
}

function exampleKey(entry) {
  if (!entry.fictional) return undefined;
  return entry.example ?? {'fictional host a':'a', 'fictional host b':'b'}[normalizeName(entry.name)];
}

export function missingExamples(entries) {
  const loaded = new Set(entries.map(exampleKey));
  return fictionalExamples().filter(entry => !loaded.has(entry.example));
}

export function restoreComparisons(entries, text) {
  const backup = JSON.parse(text);
  if (backup?.format !== backupFormat || backup.version !== 1 || !Array.isArray(backup.entries)) {
    throw new Error('Unsupported comparison backup.');
  }
  const restored = [...entries];
  const ids = new Set(entries.map(entry => entry.id));
  const scenarios = new Set(entries.map(scenarioKey));
  const backupIds = new Set();
  for (const row of backup.entries) {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || backupIds.has(row.id)
      || typeof row.name !== 'string' || row.name.length > 120
      || (row.fictional !== undefined && typeof row.fictional !== 'boolean')
      || (row.example !== undefined && (!row.fictional || !['a','b'].includes(row.example)))
      || fields.some(([key]) => !(typeof row[key] === 'number' && Number.isFinite(row[key]))
        && !(typeof row[key] === 'string' && /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(row[key]) && Number.isFinite(Number(row[key])))
        && row[key] !== '')) {
      throw new Error('Invalid comparison in backup.');
    }
    backupIds.add(row.id);
    const key = scenarioKey(row);
    if (scenarios.has(key)) continue;
    const id = ids.has(row.id) ? crypto.randomUUID() : row.id;
    ids.add(id);
    scenarios.add(key);
    const {name, fictional, example} = row;
    restored.push({id, name, fictional, example, ...Object.fromEntries(fields.map(([field]) => [field, row[field]]))});
  }
  return restored;
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('placement-calculator');
  if (root) initialize(root);
}
function initialize(root) {
  const key = 'vending-scout-placement-v1';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  let entries = [];
  const message = root.querySelector('[data-message]');
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(saved) || saved.some(e => !e || typeof e.id !== 'string' || typeof e.name !== 'string') || new Set(saved.map(e=>e.id)).size !== saved.length) throw new Error('Invalid saved data');
    entries = saved;
  } catch { message.textContent = 'Saved comparisons could not be read. Existing stored data will only be replaced when you edit the calculator.'; }
  const table = root.querySelector('[data-comparison]');
  const summary = root.querySelector('[data-summary]');
  const loadExamples = root.querySelector('[data-examples]');
  const clearExamples = root.querySelector('[data-clear-examples]');
  const exportButton = root.querySelector('[data-export]');
  const restoreInput = root.querySelector('[data-restore-file]');
  function persist(status = 'Comparison saved in this browser.') {
    try { localStorage.setItem(key, JSON.stringify(entries)); message.textContent = status; }
    catch { message.textContent = 'Browser storage is unavailable or full. Your edits are only available until this page closes.'; }
  }
  function updateResults() {
    const duplicates = duplicateHostIds(entries);
    const best = highestIds(entries);
    const names = entries.filter(e=>best.includes(e.id)).map(e=>e.name);
    summary.textContent = !best.length ? 'Add a host and complete its assumptions to compare estimates.' : `${best.length > 1 ? 'Tied for highest' : 'Highest'} estimated weekly contribution: ${names.join(', ')} (${money(calculate(entries.find(e=>e.id===best[0])).contribution)}). This is an estimate, not actual revenue or a guarantee.`;
    for (const entry of entries) {
      const column = entries.indexOf(entry);
      const duplicate = duplicates.has(entry.id);
      const result = entry.name.trim() && !duplicate ? calculate(entry) : null;
      for (const cell of table.querySelectorAll(`[data-column="${column}"][data-output]`)) {
        const field = cell.dataset.output;
        cell.classList.toggle('highest-contribution', field === 'contribution' && best.includes(entry.id));
        cell.textContent = result ? (field === 'units' ? new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(result.units) : money(result[field])) : '—';
      }
      const badge = table.querySelector(`[data-best="${column}"]`);
      badge.textContent = best.includes(entry.id) ? (best.length > 1 ? 'Joint highest estimate' : 'Highest estimate') : '';
      table.querySelector(`[data-validation="${column}"]`).textContent = duplicate ? 'Duplicate host and assumptions. Change an assumption or remove this column.' : result ? 'Complete estimate' : 'Complete the name and all valid assumptions. Days: whole number 0–7; percentages: 0–100; other values: nonnegative. Zero is allowed.';
      for (const input of table.querySelectorAll(`[data-column="${column}"] input`)) input.setAttribute('aria-invalid', String(!input.checkValidity() || (input.dataset.field === 'name' && !input.value.trim())));
    }
  }
  function render() {
    clearExamples.disabled = !entries.some(entry => entry.fictional === true);
    exportButton.disabled = !entries.length;
    if (!entries.length) { table.innerHTML = '<p class="empty">No comparison hosts yet. Add a prospective host manually or load clearly labeled fictional examples. No live search is required.</p>'; updateResults(); return; }
    const input = (entry, column, field, label, attributes='') => `<input data-field="${field}" aria-label="${escape(label)} for host ${column+1}" value="${escape(entry[field])}" required ${attributes}>`;
    const row = (label, cells) => `<tr><th scope="row">${label}</th>${cells}</tr>`;
    table.innerHTML = `<table><caption>Prospective hosts — assumptions and estimated weekly results (USD)</caption><thead><tr><th scope="col">Comparison</th>${entries.map((entry,i)=>`<th scope="col">Host ${i+1}${entry.fictional ? '<span class="fictional-label">Fictional example · not a real host</span>' : ''}<span class="best-label" data-best="${i}"></span><button type="button" class="secondary" data-remove="${escape(entry.id)}" aria-label="Remove host ${i+1}">Remove</button></th>`).join('')}</tr></thead><tbody>` +
      row('Prospective host name',entries.map((e,i)=>`<td data-column="${i}">${input(e,i,'name','Prospective host name','type="text" maxlength="120"')}</td>`).join('')) +
      fields.map(([field,label,min,max,step])=>row(label,entries.map((e,i)=>`<td data-column="${i}">${input(e,i,field,label,`type="number" min="${min}" ${max!==null ? `max="${max}"` : ''} step="${step}"`)}</td>`).join(''))).join('') +
      row('Input status',entries.map((e,i)=>`<td class="validation" data-validation="${i}"></td>`).join('')) +
      [['units','Estimated products sold / week'],['margin','Estimated product margin / item'],['revenue','Estimated weekly revenue'],['productCosts','Estimated weekly product costs'],['commissionCost','Estimated weekly host commission'],['travel','Weekly travel costs'],['contribution','Estimated weekly location contribution']].map(([field,label])=>row(label,entries.map((e,i)=>`<td class="${field==='contribution' ? 'contribution' : ''}" data-column="${i}" data-output="${field}"></td>`).join(''))).join('') + '</tbody></table>';
    updateResults();
  }
  root.querySelector('[data-add]').addEventListener('click',()=>{
    entries.push({id:crypto.randomUUID(),name:'',...Object.fromEntries(fields.map(([field])=>[field,'']))});
    persist(); render(); table.querySelector(`[data-column="${entries.length-1}"] input`).focus();
  });
  loadExamples.addEventListener('click',()=>{
    const examples = missingExamples(entries);
    if (!examples.length) { message.textContent = 'The fictional examples are already loaded.'; return; }
    entries.push(...examples); persist(); render();
  });
  clearExamples.addEventListener('click', () => {
    const remaining = entries.filter(entry => entry.fictional !== true);
    const count = entries.length - remaining.length;
    const label = count === 1 ? 'fictional example' : 'fictional examples';
    if (!count || !window.confirm(`Remove ${count} ${label}? Manually entered comparisons will stay.`)) return;
    entries = remaining;
    persist(`Removed ${count} ${label}.`);
    render();
    loadExamples.focus();
  });
  exportButton.addEventListener('click', () => {
    const backup = JSON.stringify({format:backupFormat, version:1, entries}, null, 2);
    const url = URL.createObjectURL(new Blob([backup], {type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vending-scout-comparisons.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  root.querySelector('[data-restore]').addEventListener('click', () => restoreInput.click());
  restoreInput.addEventListener('change', async () => {
    const file = restoreInput.files[0];
    restoreInput.value = '';
    if (!file) return;
    try {
      const restored = restoreComparisons(entries, await file.text());
      const added = restored.length - entries.length;
      if (!added) { message.textContent = 'This backup has no new comparisons.'; return; }
      entries = restored;
      persist(`Restored ${added} ${added === 1 ? 'comparison' : 'comparisons'} from backup.`);
      render();
    } catch {
      message.textContent = 'Could not restore comparisons. Choose a valid Vending Scout comparison JSON backup.';
    }
  });
  table.addEventListener('input',event=>{
    const input = event.target.closest('input[data-field]'); if (!input) return;
    const entry = entries[Number(input.closest('[data-column]').dataset.column)];
    if (entry.fictional && input.dataset.field === 'name') entry.example = exampleKey(entry);
    entry[input.dataset.field] = input.value; persist(); updateResults();
  });
  table.addEventListener('click',event=>{
    const button = event.target.closest('[data-remove]'); if (!button) return;
    entries = entries.filter(e=>e.id!==button.dataset.remove); persist(); render(); root.querySelector('[data-add]').focus();
  });
  render();
}
