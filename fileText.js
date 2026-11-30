/* Pulls plain text out of a .pdf, .docx or .txt file, in the browser.
   The PDF and Word readers load from cdnjs only when first needed.
   readFileText({ name, blob }) resolves to the text, or null when the type can't be read. */
(function () {
  'use strict';

  var PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  var MAMMOTH = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js';
  var scripts = {};

  function loadScript(src) {
    return scripts[src] || (scripts[src] = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { delete scripts[src]; reject(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    }));
  }

  window.readFileText = async function (f) {
    if (/\.txt$/i.test(f.name)) return f.blob.text();
    if (/\.docx$/i.test(f.name)) {
      await loadScript(MAMMOTH);
      return (await window.mammoth.extractRawText({ arrayBuffer: await f.blob.arrayBuffer() })).value;
    }
    if (!/\.pdf$/i.test(f.name)) return null;
    await loadScript(PDFJS + 'pdf.min.js');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
    var pdf = await window.pdfjsLib.getDocument({ data: await f.blob.arrayBuffer() }).promise;
    var out = [];
    for (var p = 1; p <= pdf.numPages; p++) {
      var items = (await (await pdf.getPage(p)).getTextContent()).items;
      // Rebuild lines by height on the page so table rows stay together
      var rows = {};
      items.forEach(function (it) {
        if (!it.str || !it.str.trim()) return;
        var y = Math.round(it.transform[5] / 3);
        (rows[y] = rows[y] || []).push(it);
      });
      Object.keys(rows).sort(function (a, b) { return b - a; }).forEach(function (y) {
        out.push(rows[y].sort(function (a, b) { return a.transform[4] - b.transform[4]; }).map(function (it) { return it.str; }).join(' '));
      });
    }
    return out.join('\n');
  };
})();
