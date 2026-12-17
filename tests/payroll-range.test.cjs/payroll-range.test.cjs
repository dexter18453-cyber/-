const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
function extract(name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' not found');
  let depth = 0;
  for (let j = src.indexOf('{', i); j < src.length; j++) {
    if (src[j] === '{') depth++;
    if (src[j] === '}' && --depth === 0) return src.slice(i, j + 1);
  }
  throw new Error('unterminated ' + name);
}
const plus = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const payrollPeriods = st => st.settings.payrollPeriods || [];
const wagePending = e => e.pending || 0;
const wageNet = e => e.amount || 0;
const tipNet = e => e.tip || 0;
const today = () => '2026-12-17';
eval(extract('legacyCycle'));
eval(extract('cycleFor'));
eval(extract('payrollRange'));
const entry = { kind: 'income', source: 'Πλαίσιο', date: '2026-12-10', amount: 500, tip: 20 };
const fixed = { payMode: 'fixed16', paySwitchStart: '2026-12-01', payFirstFixed: '2026-12-16', start: '2026-12-01', payDay: '2026-12-15' };
assert.equal(payrollRange({ settings: fixed, entries: [entry] }, '2026-12-17').start, '2026-12-01');
assert.equal(payrollRange({ settings: { ...fixed, payrollPeriods: [{ start: '2026-12-01', end: '2026-12-16', paidDate: '2026-12-16' }] }, entries: [entry] }, '2026-12-17').start, '2026-12-16');
const legacy = { start: '2026-12-17', payDay: '2026-12-31' };
assert.deepEqual(legacyCycle('2026-12-10', legacy), ['2026-12-02', '2026-12-16']);
assert.equal(payrollRange({ settings: legacy, entries: [entry] }, '2026-12-17').start, '2026-12-02');
console.log('payroll-range: ok');
