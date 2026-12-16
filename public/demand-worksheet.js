const storageKey = 'vending-scout-demand-v1';
const backupFormat = 'vending-scout-three-segment-demand';
const suggestions = ['Employees', 'Apartment Residents', 'Recreation Facility Visitors'];
const fields = [
  ['name', 'Customer segment name', 'text', 120],
  ['description', 'Brief demographic description', 'text', 240],
  ['minPrice', 'Minimum interview price per purchase ($)', 'number', '0.01'],
  ['maxPrice', 'Maximum interview price per purchase ($)', 'number', '0.01'],
  ['buyers', 'Estimated distinct snack buyers', 'number', '1'],
  ['frequency', 'Average purchases per buyer per week', 'number', 'any'],
  ['source', 'Source or interview date', 'text', 240],
  ['evidence', 'Evidence status', 'select'],
];
const blankSegments = () => suggestions.map(() => Object.fromEntries(fields.map(([key]) => [key, ''])));
const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
const purchases = new Intl.NumberFormat('en-US', {maximumFractionDigits: 6});

export function calculateSegment(segment) {
  const errors = {};
  const number = key => {
    if (segment[key].trim() === '') return undefined;
    const value = Number(segment[key]);
    if (!Number.isFinite(value) || value < 0) {
      errors[key] = 'Enter a finite, nonnegative number.';
      return undefined;
    }
    return value;
  };
  const min = number('minPrice');
  const max = number('maxPrice');
  const buyers = number('buyers');
  const frequency = number('frequency');
  if (buyers !== undefined && !Number.isSafeInteger(buyers)) {
    errors.buyers = 'Enter a whole number of distinct buyers.';
  }
  for (const [key, value] of [['minPrice', min], ['maxPrice', max]]) {
    if (value !== undefined && !Number.isSafeInteger(Math.round(value * 100))) {
      errors[key] = 'Enter a smaller price.';
    } else if (value !== undefined && Number(value.toFixed(2)) !== value) {
      errors[key] = 'Enter a price to the nearest cent.';
    }
  }
  if (min !== undefined && max !== undefined && min > max) {
    errors.maxPrice = 'Maximum price must be at least the minimum price.';
  }
  if (segment.evidence === 'interview' && !segment.source.trim()) {
    errors.source = 'Enter a source or interview date for interview-supported evidence.';
  }
  if (Object.keys(errors).length) return {errors};
  if (!segment.name.trim() || !segment.description.trim() || !segment.evidence
      || [min, max, buyers, frequency].includes(undefined)) return {errors};
  const weekly = buyers * frequency;
  const low = weekly * min;
  const high = weekly * max;
  if (![weekly, low, high].every(Number.isFinite)) {
    return {errors: {frequency: 'The estimate is too large. Check buyer count, frequency, and prices.'}};
  }
  return {errors, estimate: {weekly, low, high}};
}

export function combinedEstimate(results, distinct) {
  if (!distinct || results.length !== suggestions.length || results.some(result => !result.estimate)) return undefined;
  const total = {weekly: 0, low: 0, high: 0};
  for (const {estimate} of results) {
    for (const key of Object.keys(total)) total[key] += estimate[key];
  }
  return Object.values(total).every(Number.isFinite) ? total : undefined;
}

export function readWorksheet(text) {
  const data = JSON.parse(text);
  if (data?.format !== backupFormat || data.version !== 1 || !Array.isArray(data.segments)
      || data.segments.length !== suggestions.length || typeof data.distinct !== 'boolean') {
    throw new Error('Unsupported worksheet backup.');
  }
  const segments = data.segments.map(segment => Object.fromEntries(fields.map(([key, , type, limit]) => {
    const value = segment?.[key];
    if (typeof value !== 'string' || (type === 'text' && value.length > limit)
        || (type === 'select' && !['', 'interview', 'planning'].includes(value))
        || (type === 'number' && value !== '' && !/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value))) {
      throw new Error('Invalid worksheet field.');
    }
    return [key, value];
  })));
  return {segments, distinct: data.distinct};
}

function initialize(root) {
  let state = {segments: blankSegments(), distinct: false};
  const message = root.querySelector('[data-demand-message]');
  const distinct = root.querySelector('[data-demand-distinct]');
  const fileInput = root.querySelector('[data-demand-file]');
  const combined = root.querySelector('[data-demand-combined]');
  const snapshot = () => JSON.stringify({format: backupFormat, version: 1, ...state}, null, 2);
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) state = readWorksheet(saved);
  } catch {
    message.textContent = 'Saved worksheet could not be read. You can restore a JSON backup.';
  }

  const estimateRows = [
    ['weekly', 'Total weekly purchases', purchases],
    ['low', 'Low estimated weekly gross snack revenue', dollars],
    ['high', 'High estimated weekly gross snack revenue', dollars],
  ];
  const outputMarkup = estimateRows.map(([key, label]) =>
    `<dt>${label}</dt><dd data-demand-output="${key}">—</dd>`).join('');
  const segmentList = root.querySelector('[data-demand-segments]');
  segmentList.innerHTML = suggestions.map((suggestion, index) => `
    <fieldset class="demand-segment">
      <legend>Segment ${index + 1}</legend>
      <div class="demand-fields">
        ${fields.map(([key, label, type, option]) => {
          const attributes = `name="${key}" aria-describedby="demand-error-${index}-${key}"`;
          const control = type === 'select'
            ? `<select ${attributes}><option value="">Choose evidence status</option><option value="interview">Interview-supported</option><option value="planning">Planning assumption</option></select>`
            : `<input ${attributes} type="${type}" ${type === 'number' ? `min="0" step="${option}"` : `maxlength="${option}"`}
              ${key === 'name' ? `placeholder="${suggestion}"` : ''}>`;
          return `<label>${label}${control}<small id="demand-error-${index}-${key}" class="demand-error" hidden></small></label>`;
        }).join('')}
      </div>
      <dl class="demand-estimates">${outputMarkup}</dl>
      <p data-segment-status class="demand-status"></p>
    </fieldset>`).join('');
  combined.querySelector('dl').innerHTML = outputMarkup;
  const cards = [...segmentList.querySelectorAll('fieldset')];

  function writeOutputs(container, estimate) {
    for (const [key, , formatter] of estimateRows) {
      container.querySelector(`[data-demand-output="${key}"]`).textContent =
        estimate ? formatter.format(estimate[key]) : '—';
    }
  }

  function updateResults() {
    const results = state.segments.map((segment, index) => {
      const card = cards[index];
      const result = calculateSegment(segment);
      for (const [key] of fields) {
        const control = card.querySelector(`[name="${key}"]`);
        if (control.validity.badInput) result.errors[key] = 'Enter a valid number.';
        const error = card.querySelector(`#demand-error-${index}-${key}`);
        error.textContent = result.errors[key] ?? '';
        error.hidden = !result.errors[key];
        control.setAttribute('aria-invalid', String(!error.hidden));
      }
      if (Object.keys(result.errors).length) delete result.estimate;
      writeOutputs(card, result.estimate);
      card.querySelector('[data-segment-status]').textContent = result.estimate
        ? (segment.evidence === 'interview' ? 'Interview-supported estimate' : 'Estimate based on planning assumptions')
        : 'Complete the segment and correct any errors to see its estimate.';
      return result;
    });
    const names = state.segments.map(segment => segment.name.trim().replace(/\s+/g, ' ').toLowerCase());
    const repeatedNames = new Set(names.filter(Boolean)).size < names.filter(Boolean).length;
    const total = combinedEstimate(results, state.distinct && !repeatedNames);
    combined.querySelector('dl').hidden = !total;
    writeOutputs(combined, total);
    const status = combined.querySelector('[data-combined-status]');
    if (repeatedNames) status.textContent = 'Combined estimates require different segment names and distinct buyers.';
    else if (results.some(result => !result.estimate)) status.textContent = 'Combined estimates require all three complete segments.';
    else if (!state.distinct) status.textContent = 'Confirm that no buyer is counted in more than one segment to see combined estimates.';
    else if (!total) status.textContent = 'Combined estimate is too large. Check the segment inputs.';
    else status.textContent = state.segments.some(segment => segment.evidence === 'planning')
      ? 'Combined estimate includes planning assumptions.' : 'Combined estimate based on interview-supported inputs.';
  }

  function populate() {
    cards.forEach((card, index) => {
      for (const [key] of fields) card.querySelector(`[name="${key}"]`).value = state.segments[index][key];
    });
    distinct.checked = state.distinct;
    updateResults();
  }

  function save(status = 'Worksheet saved in this browser.') {
    try {
      localStorage.setItem(storageKey, snapshot());
      message.textContent = status;
    } catch {
      message.textContent = 'Browser storage is unavailable. Export a backup to keep your entries.';
    }
  }

  segmentList.addEventListener('input', event => {
    const control = event.target;
    const index = cards.indexOf(control.closest('fieldset'));
    state.segments[index][control.name] = control.value;
    state.distinct = distinct.checked = false;
    save();
    updateResults();
  });
  distinct.addEventListener('change', () => {
    state.distinct = distinct.checked;
    save();
    updateResults();
  });
  root.querySelector('[data-demand-export]').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([snapshot()], {type: 'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'vending-scout-demand-worksheet.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  root.querySelector('[data-demand-restore]').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const [file] = fileInput.files;
    fileInput.value = '';
    if (!file) return;
    let restored;
    try {
      restored = readWorksheet(await file.text());
    } catch {
      message.textContent = 'Could not restore. Choose a valid Three-Segment Demand Worksheet JSON backup.';
      return;
    }
    if (JSON.stringify(restored.segments) === JSON.stringify(state.segments)) {
      message.textContent = 'This backup already matches the current worksheet.';
      return;
    }
    if (state.segments.some(segment => Object.values(segment).some(Boolean))
        && !window.confirm('Replace the current three segments with this backup?')) return;
    state = {segments: restored.segments, distinct: false};
    populate();
    save('Worksheet restored. Confirm distinct buyers again before combining segments.');
  });

  populate();
}

if (typeof document !== 'undefined') {
  const worksheet = document.getElementById('demand-worksheet');
  if (worksheet) initialize(worksheet);
}
