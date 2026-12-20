// Concurrency-safe invoice number allocator backed by the `invoice_counters` collection.
// Must be called inside `runInTransaction((txApp) => ...)` so SQLite serializes writes
// and counter increments roll back automatically if payment creation fails.

function allocateInvoiceNo(txApp, RecordCtor, nowDate = new Date(), hookDir = '') {
  const libPath = hookDir ? `${hookDir}/lib/phase7b.js` : './phase7b.js';
  const { currentYearIST, formatInvoiceNo } = require(libPath);
  const year = currentYearIST(nowDate);

  let counter;
  const rows = txApp.findRecordsByFilter(
    'invoice_counters',
    'year = {:year}',
    '',
    1,
    0,
    { year },
  );

  if (rows.length > 0) {
    counter = rows[0];
  } else {
    const col = txApp.findCollectionByNameOrId('invoice_counters');
    counter = new RecordCtor(col);
    counter.set('year', year);
    counter.set('last_seq', 0);
  }

  const nextSeq = (Number(counter.get('last_seq')) || 0) + 1;
  counter.set('last_seq', nextSeq);
  txApp.save(counter);

  return formatInvoiceNo(year, nextSeq);
}

module.exports = { allocateInvoiceNo };
