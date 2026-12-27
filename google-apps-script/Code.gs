/**
 * Connects the Money Tracker website to this spreadsheet.
 * Reads and writes the Outflow, Inflow, Transfers and Credit tabs of this spreadsheet.
 * Columns are found by their header text, so you can reorder them but not rename them.
 */
const TABS = {
  out: { sheet: 'Outflow', cols: { ts: 'Timestamp', date: 'Date', name: 'Transaction Name', cat: 'Category', amt: 'Amount', acc: 'Mode of Payment', aff: 'Affordability', ess: 'Essentiality', note: 'Notes' } },
  in: { sheet: 'Inflow', cols: { ts: 'Timestamp', date: 'Date', name: 'Source', cat: 'Category', amt: 'Amount', acc: 'Mode of Payment', note: 'Notes' } },
  xfer: { sheet: 'Transfers', cols: { ts: 'Timestamp', date: 'Date', acc: 'Sender', to: 'Recipient', amt: 'Amount', fee: 'Fees', note: 'Notes' } },
  credit: { sheet: 'Credit', cols: { ts: 'Timestamp', date: 'Date', name: 'Transaction Name', platform: 'Platform', amt: 'Total Amount', ptype: 'Payment Type', num: 'Number of Payments', inst: 'Installment Amount', day: 'Due Day', aff: 'Affordability', ess: 'Essentiality', note: 'Notes' } }
};
const NUMERIC = ['amt', 'aff', 'ess', 'fee', 'num', 'inst', 'day'];
const SETTINGS = 'App Settings';

const ACTIONS = { getData: getData, addEntry: addEntry, updateEntry: updateEntry, deleteEntry: deleteEntry, saveSettings: saveSettings };

/** Run this once from the editor. It creates your key and shows it in the log. */
function showKey() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('KEY')) props.setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  SpreadsheetApp.getActiveSpreadsheet().getName(); // asks for sheet access now
  Logger.log('Your key: ' + props.getProperty('KEY'));
}

/** Run this if your key leaks. Every device must then be connected again. */
function resetKey() {
  PropertiesService.getScriptProperties().deleteProperty('KEY');
  showKey();
}

function doGet() { return reply_({ ok: true, data: 'Money Tracker is running.' }); }

/** The website sends every request here. Nothing is read or changed without the key. */
function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key || req.key !== key) return reply_({ ok: false, auth: true, error: 'That key is not right.' });
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, req.fn)) return reply_({ ok: false, error: 'Unknown request.' });
    return reply_({ ok: true, data: ACTIONS[req.fn].apply(null, req.args || []) });
  } catch (err) {
    return reply_({ ok: false, busy: !!err.busy, error: String(err.message || err) });
  }
}
function reply_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function getData() {
  const rows = [];
  Object.keys(TABS).forEach(function (t) {
    const tab = openTab_(t);
    tab.values.forEach(function (v, i) {
      if (i > 0 && isEntry_(tab, v)) rows.push(toRecord_(t, tab, v));
    });
  });
  return { rows: rows, settings: readSettings_() };
}

function addEntry(type, rec) {
  return locked_(function () {
    const tab = openTab_(type), sh = tab.sheet;
    // A retry after a dropped connection must not log the same thing twice.
    const again = tab.values.some(function (v, i) { return i > 0 && sameTime_(v[tab.at.ts], rec.ts); });
    if (again) return true;

    let last = 0;
    tab.values.forEach(function (v, i) { if (i > 0 && isEntry_(tab, v)) last = i + 1; });
    const fresh = new Array(tab.width).fill('');
    Object.keys(tab.at).forEach(function (k) { fresh[tab.at[k]] = toCell_(k, rec[k], tab.tz); });

    if (!last) {
      const row2 = tab.values[1];
      if (row2 && row2.some(function (c) { return c !== ''; })) sh.insertRowBefore(2);
      sh.getRange(2, 1, 1, tab.width).setValues([fresh]);
      return true;
    }
    // Insert INSIDE the table (above its last entry), then put the entries back in order.
    // This makes the table grow, so totals and the Database tab include the new row.
    const range = sh.getRange(last, 1, 1, tab.width);
    const formulas = range.getFormulas()[0], formats = range.getNumberFormats();
    const previous = tab.values[last - 1].map(function (c, i) { return formulas[i] || safeText_(c); });
    sh.insertRowBefore(last);
    try {
      sh.getRange(last, 1, 2, tab.width)
        .setNumberFormats([formats[0], formats[0]])
        .setValues([previous, fresh]);
      SpreadsheetApp.flush();
    } catch (e) {
      sh.getRange(last + 1, 1, 1, tab.width).setValues([previous]);
      sh.deleteRow(last);
      throw e;
    }
    return true;
  });
}

function updateEntry(type, key, rec) {
  return locked_(function () {
    const tab = openTab_(type), row = findRow_(type, tab, key);
    Object.keys(tab.at).forEach(function (k) {
      if (k !== 'ts' && k in rec) tab.sheet.getRange(row, tab.at[k] + 1).setValue(toCell_(k, rec[k], tab.tz));
    });
    return true;
  });
}

function deleteEntry(type, key) {
  return locked_(function () {
    const tab = openTab_(type);
    tab.sheet.deleteRow(findRow_(type, tab, key));
    return true;
  });
}

function saveSettings(list) {
  return locked_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(SETTINGS) || ss.insertSheet(SETTINGS, ss.getNumSheets());
    const out = [['Kind', 'Name', 'Amount', 'Day', 'Account']].concat(list.map(function (s) {
      return [s.kind, safeText_(s.name || ''), Number(s.amt) || 0, s.day || '', safeText_(s.acc || '')];
    }));
    sh.clearContents();
    sh.getRange(1, 1, out.length, 5).setValues(out);
    return true;
  });
}

/* ---------- helpers ---------- */

function locked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { const e = new Error('The sheet is busy.'); e.busy = true; throw e; }
  try { const r = fn(); SpreadsheetApp.flush(); return r; } finally { lock.releaseLock(); }
}

function openTab_(type) {
  const def = TABS[type];
  if (!def) throw new Error('Unknown entry type.');
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(def.sheet);
  if (!sheet) throw new Error('The "' + def.sheet + '" tab is missing from the sheet.');
  const values = sheet.getDataRange().getValues();
  const heads = values[0].map(function (h) { return String(h).trim(); });
  const at = {};
  Object.keys(def.cols).forEach(function (k) {
    const i = heads.indexOf(def.cols[k]);
    if (i >= 0) at[k] = i;
    else if (k !== 'note') throw new Error('The "' + def.sheet + '" tab has no "' + def.cols[k] + '" column.');
  });
  return { sheet: sheet, values: values, at: at, width: heads.length, tz: ss.getSpreadsheetTimeZone() };
}

function isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v); }
function isEntry_(tab, v) { return isDate_(v[tab.at.date]) || isDate_(v[tab.at.ts]); }
function sameTime_(cell, ms) { return isDate_(cell) ? !!ms && Math.abs(cell.getTime() - ms) < 5 : !ms; }

function toRecord_(type, tab, v) {
  const r = { t: type };
  Object.keys(tab.at).forEach(function (k) {
    const c = v[tab.at[k]];
    if (k === 'ts') r.ts = isDate_(c) ? c.getTime() : 0;
    else if (k === 'date') r.date = Utilities.formatDate(isDate_(c) ? c : v[tab.at.ts], tab.tz, 'yyyy-MM-dd');
    else if (NUMERIC.indexOf(k) >= 0) r[k] = Number(c) || 0;
    else r[k] = isDate_(c) ? Utilities.formatDate(c, tab.tz, 'M/d/yyyy') : String(c).trim();
  });
  return r;
}

function findRow_(type, tab, key) {
  for (let i = tab.values.length - 1; i > 0; i--) {
    const v = tab.values[i];
    if (!isEntry_(tab, v) || !sameTime_(v[tab.at.ts], key.ts)) continue;
    const r = toRecord_(type, tab, v);
    if (r.date === key.date && r.amt === key.amt && (r.name || '') === (key.name || '') && r.acc === key.acc) return i + 1;
  }
  throw new Error('That entry was changed or removed in the sheet. Refresh and try again.');
}

function toCell_(k, v, tz) {
  if (k === 'ts') return new Date(v);
  if (k === 'date') return Utilities.parseDate(v, tz, 'yyyy-MM-dd');
  if (NUMERIC.indexOf(k) >= 0) return k === 'fee' || k === 'amt' ? Number(v) || 0 : (v ? Number(v) : '');
  return safeText_(v == null ? '' : v);
}

/** Stops Sheets from turning text like "7-11" into a date or "=..." into a formula. */
function safeText_(v) { return typeof v === 'string' && /^[=+\-\d'.]/.test(v) ? "'" + v : v; }

function readSettings_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SETTINGS);
  if (!sh) return [];
  return sh.getDataRange().getValues().slice(1).filter(function (r) { return r[0]; }).map(function (r) {
    return { kind: String(r[0]), name: String(r[1]), amt: Number(r[2]) || 0, day: Number(r[3]) || 0, acc: String(r[4]) };
  });
}
