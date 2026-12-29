// Calendar arithmetic uses UTC midnight as a date-only representation.
// The viewer's local date, never their UTC date, determines "today".
const day = 86400000;
const displayDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric'
});
const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' });
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const icalDay = ms => iso(ms).replaceAll('-', '');

export function localDate(clock) {
  return iso(Date.UTC(clock.getFullYear(), clock.getMonth(), clock.getDate()));
}

function midnight(value) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && iso(ms) === value ? ms : NaN;
}

export function calculate(date, length, countsStart, today) {
  const start = midnight(date);
  const now = midnight(today);
  if (!Number.isFinite(start) || !Number.isFinite(now) || start < Date.UTC(1900, 0) || start >= Date.UTC(9990, 0)) {
    return { error: 'Choose a valid date between 1900 and 9989.', field: 'start' };
  }
  if (!/^\d+$/.test(length) || Number(length) < 1 || Number(length) > 3650) {
    return { error: 'Enter a whole number from 1 to 3,650 days.', field: 'days' };
  }
  const first = start + (countsStart ? 0 : day);
  const last = first + (Number(length) - 1) * day;
  return { first, last, remaining: (last - now) / day };
}

// One date-only event, without a store name, receipt, URL or automatic alarm.
export function makeEvent(reminder, deadline, stamp, id) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ReturnReady//Return window calculator//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + id + '@returnready',
    'DTSTAMP:' + stamp.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,''),
    'DTSTART;VALUE=DATE:' + icalDay(reminder),
    'DTEND;VALUE=DATE:' + icalDay(reminder + day),
    'SUMMARY:Check return window',
    'DESCRIPTION:Estimated last day ' + iso(deadline) + '. Confirm with seller.',
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  ].join('\r\n');
}

function setup() {
  const el = id => document.getElementById(id);
  const form = el('choices');
  const start = el('start');
  const length = el('days');
  const advance = el('advance');
  const download = el('download');
  const status = el('status');
  const clock = () => localDate(new Date());
  let renderedToday = clock();
  start.value = renderedToday;
  function render() {
    renderedToday = clock();
    const result = calculate(start.value, length.value, el('rule').value === 'same', renderedToday);
    const delivery = form.elements.basis.value === 'delivery';
    el('date-label').textContent = delivery ? 'Delivery date' : 'Purchase date';
    start.setAttribute('aria-invalid', String(result.field === 'start'));
    length.setAttribute('aria-invalid', String(result.field === 'days'));
    el('error').textContent = result.error || '';
    el('error').hidden = !result.error;
    el('estimate').hidden = Boolean(result.error);
    el('calendar').hidden = Boolean(result.error) || result.remaining < 0;
    download.disabled = true;
    if (result.error) return;

    const { first, last, remaining } = result;
    el('deadline').textContent = displayDate.format(last);
    el('deadline').dateTime = iso(last);
    const relative = remaining === 0 ? 'Today' : remaining === 1 ? 'Tomorrow'
      : remaining > 1 ? remaining + ' days from today'
      : remaining === -1 ? 'Yesterday' : -remaining + ' days ago';
    el('relative').textContent = weekday.format(last) + ' · ' + relative;
    el('explanation').textContent = 'Day 1 is ' + displayDate.format(first) + '. '
      + (remaining < 0 ? 'This estimate has passed. Ask the seller about your options.' : 'Weekends and holidays count.');
    if (remaining < 0) return;
    const reminder = last - Number(advance.value) * day;
    if (Number(advance.value) > remaining) {
      status.textContent = 'That reminder date has passed. Choose a later date.';
      return;
    }
    status.textContent = 'All-day event for ' + displayDate.format(reminder) + '.';
    download.disabled = false;
    return { reminder, last };
  }

  form.addEventListener('input', render);
  form.addEventListener('change', render);
  form.addEventListener('submit', event => event.preventDefault());
  advance.addEventListener('change', render);
  window.addEventListener('pageshow', render);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  setInterval(() => { if (!document.hidden && clock() !== renderedToday) render(); }, 60000);

  download.addEventListener('click', () => {
    const event = render();
    if (!event) return;
    const uid = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
    const data = makeEvent(event.reminder, event.last, new Date(), uid);
    const url = URL.createObjectURL(new Blob([data], {type: 'text/calendar;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'return-reminder-' + iso(event.reminder) + '.ics';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  });
  render();
  el('tool').hidden = false;
  el('manual').hidden = true;
}

if (typeof document !== 'undefined') setup();
