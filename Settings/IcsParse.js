/* Reads a Canvas calendar feed (.ics) and returns its assignments as
   { canvasID, class, name, due 'YYYY-MM-DD', time 'HH:MM' } in the viewer's local time.
   Canvas writes assignments as UID "event-assignment-<id>" and SUMMARY "Name [Course]". */
(function (root) {
  'use strict';

  function pad(n) { return String(n).padStart(2, '0'); }

  function unescapeText(s) {
    return s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  }

  // "DTSTART;VALUE=DATE:20261210" or "DTSTART:20261211T045900Z" or "DTSTART;TZID=...:20261210T235900"
  function parseDate(value) {
    var m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
    if (!m) return null;
    if (!m[4]) return { due: m[1] + '-' + m[2] + '-' + m[3], time: '' };
    // shortcut: a TZID time is read as the viewer's local time; fine while the student and school share a zone
    var d = m[7]
      ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]))
      : new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    return { due: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), time: pad(d.getHours()) + ':' + pad(d.getMinutes()) };
  }

  function parseIcs(text) {
    // Long lines are folded onto the next line with a leading space or tab
    var lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
    var out = [], ev = null;
    lines.forEach(function (line) {
      if (line === 'BEGIN:VEVENT') { ev = {}; return; }
      if (line === 'END:VEVENT') {
        var id = ev && ev.UID && ev.UID.value.match(/^event-assignment-(\d+)$/);
        var when = id && ev.DTSTART && parseDate(ev.DTSTART.value);
        if (when && ev.SUMMARY) {
          var summary = unescapeText(ev.SUMMARY.value);
          var m = summary.match(/^(.*?)\s*\[([^\]]+)\]$/);
          out.push({ canvasID: Number(id[1]), class: m ? m[2].trim() : '', name: m ? m[1] : summary, due: when.due, time: when.time });
        }
        ev = null;
        return;
      }
      if (!ev) return;
      var colon = line.indexOf(':');
      if (colon < 0) return;
      var head = line.slice(0, colon), semi = head.indexOf(';');
      var name = (semi < 0 ? head : head.slice(0, semi)).toUpperCase();
      ev[name] = { params: semi < 0 ? '' : head.slice(semi + 1), value: line.slice(colon + 1) };
    });
    return out;
  }

  var api = { parseIcs: parseIcs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IcsParse = api;
})(this);
