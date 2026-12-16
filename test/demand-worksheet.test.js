import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateSegment, combinedEstimate, readWorksheet} from '../public/demand-worksheet.js';

const segment = {
  name: 'Synthetic test segment', description: 'Fixture only', minPrice: '1.50', maxPrice: '2',
  buyers: '20', frequency: '2.5', source: 'Test fixture', evidence: 'interview',
};

test('weekly frequency per buyer yields total purchases and a gross revenue range', () => {
  assert.deepEqual(calculateSegment(segment).estimate, {weekly: 50, low: 75, high: 100});
});

test('unknown and zero are distinct, including prices, buyer counts and frequency', () => {
  for (const field of ['minPrice', 'maxPrice', 'buyers', 'frequency']) {
    assert.equal(calculateSegment({...segment, [field]: ''}).estimate, undefined);
  }
  for (const field of ['buyers', 'frequency']) {
    assert.deepEqual(calculateSegment({...segment, [field]: '0'}).estimate, {weekly: 0, low: 0, high: 0});
  }
  assert.deepEqual(calculateSegment({...segment, minPrice: '0', maxPrice: '0'}).estimate, {weekly: 50, low: 0, high: 0});
});

test('invalid inputs and unsourced interviews suppress estimates', () => {
  for (const [field, value] of [['buyers', '1.5'], ['buyers', '-1'], ['frequency', '-1'],
    ['minPrice', '-1'], ['maxPrice', '1'], ['minPrice', '1.234'], ['source', '']]) {
    const result = calculateSegment({...segment, [field]: value});
    assert.equal(result.estimate, undefined);
    assert.ok(result.errors[field]);
  }
  assert.ok(calculateSegment({...segment, source: '', evidence: 'planning'}).estimate);
});

test('combined estimates require three complete segments and distinct buyers', () => {
  const valid = calculateSegment(segment);
  assert.equal(combinedEstimate([valid, valid, valid], false), undefined);
  assert.equal(combinedEstimate([valid, valid], true), undefined);
  assert.equal(combinedEstimate([valid, valid, {}], true), undefined);
  assert.deepEqual(combinedEstimate([valid, valid, valid], true), {weekly: 150, low: 225, high: 300});
});

test('backup parsing preserves exactly three input rows and rejects invalid schemas', () => {
  const backup = {format: 'vending-scout-three-segment-demand', version: 1, distinct: false, segments: [segment, segment, segment]};
  assert.deepEqual(readWorksheet(JSON.stringify(backup)), {distinct: false, segments: backup.segments});
  for (const changes of [{version: 2}, {segments: [segment]}, {segments: [segment, segment, {...segment, buyers: 42}]}]) {
    assert.throws(() => readWorksheet(JSON.stringify({...backup, ...changes})));
  }
});
