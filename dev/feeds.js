// Serves sample calendar links the way Google, Outlook and iCloud write them.
const http = require('http');
const pad = (n) => String(n).padStart(2, '0');
const day = (n) => { const d = new Date(2026, 11, 29 + n); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; };
const wrap = (events, extra = '') => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\n${extra}${events.map((e) => `BEGIN:VEVENT\r\nDTSTAMP:20261201T000000Z\r\n${e.join('\r\n')}\r\nEND:VEVENT\r\n`).join('')}END:VCALENDAR\r\n`;

const google = wrap([
  ['UID:g1', `DTSTART;TZID=America/New_York:${day(1)}T180000`, `DTEND;TZID=America/New_York:${day(1)}T190000`, 'SUMMARY:Call with Grandma (6pm New York)'],
  ['UID:g2', 'DTSTART;TZID=America/Los_Angeles:20260907T160000', 'DTEND;TZID=America/Los_Angeles:20260907T170000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', `EXDATE;TZID=America/Los_Angeles:${day(-1)}T160000`, 'SUMMARY:Piano lesson', 'LOCATION:12 Oak St\\, Redmond'],
  ['UID:g2', `RECURRENCE-ID;TZID=America/Los_Angeles:${day(1)}T160000`, `DTSTART;TZID=America/Los_Angeles:${day(1)}T173000`, `DTEND;TZID=America/Los_Angeles:${day(1)}T183000`, 'SUMMARY:Piano lesson (moved later)'],
  ['UID:g3', `DTSTART;VALUE=DATE:${day(2)}`, `DTEND;VALUE=DATE:${day(5)}`, 'SUMMARY:Ski trip'],
  ['UID:g4', 'DTSTART:20270315T010000Z', 'DTEND:20270315T020000Z', 'SUMMARY:UTC after clocks change (6pm Mar 14)'],
  ['UID:g5', 'DTSTART;TZID=America/Los_Angeles:20190101T090000', 'DTEND;TZID=America/Los_Angeles:20190101T100000', 'SUMMARY:Very old event'],
  ['UID:g6', `DTSTART;TZID=America/Los_Angeles:${day(0)}T220000`, `DTEND;TZID=America/Los_Angeles:${day(1)}T013000`, 'SUMMARY:Late flight lands after midnight'],
  ['UID:g7', `DTSTART:${day(3)}T200000Z`, `DTEND:${day(3)}T210000Z`, 'STATUS:CANCELLED', 'SUMMARY:Cancelled and must not show'],
]);
const outlook = wrap([
  ['UID:o1', `DTSTART;TZID="Pacific Standard Time":${day(0)}T083000`, `DTEND;TZID="Pacific Standard Time":${day(0)}T090000`, 'SUMMARY:Team stand-up', 'LOCATION:Microsoft Teams'],
  ['UID:o2', `DTSTART;TZID=W. Europe Standard Time:${day(2)}T180000`, `DTEND;TZID=W. Europe Standard Time:${day(2)}T190000`, 'SUMMARY:Berlin review (9am here)'],
]);
const birthdays = wrap([
  ['UID:b1', 'DTSTART;VALUE=DATE:19900102', 'RRULE:FREQ=YEARLY', 'SUMMARY:Aunt Rosa\u2019s birthday'],
  ['UID:b2', 'DTSTART;VALUE=DATE:20200229', 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1', 'SUMMARY:Leap day friend'],
]);
let huge = [];
for (let i = 0; i < 9000; i++) {
  const d = new Date(2012 + (i % 15), i % 12, 1 + (i % 28), 8 + (i % 10));
  const s = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}0000`;
  huge.push([`UID:h${i}`, `DTSTART;TZID=America/Los_Angeles:${s}`, `DTEND;TZID=America/Los_Angeles:${s.replace(/0000$/, '3000')}`, `SUMMARY:Meeting ${i}`, `DESCRIPTION:${'Long notes from years of meetings. '.repeat(12)}`]);
}
huge = wrap(huge);
console.log('huge feed MB', (huge.length / 1e6).toFixed(1));
const files = { '/google.ics': google, '/outlook.ics': outlook, '/birthdays.ics': birthdays, '/huge.ics': huge };
http.createServer((req, res) => {
  if (req.url === '/page') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><html><body>A web page, not a calendar</body></html>'); }
  if (req.url === '/moved.ics') { res.writeHead(302, { location: '/birthdays.ics' }); return res.end(); }
  const body = files[req.url];
  res.writeHead(body ? 200 : 404, { 'content-type': 'text/calendar' });
  res.end(body || 'missing');
}).listen(8798, '127.0.0.1', () => console.log('feeds ready'));
