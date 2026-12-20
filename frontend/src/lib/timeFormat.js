// Pure time formatting helper extracted from memberBApi.js.
// start_time may be stored as "07:15" or as minutes since midnight (435). Show either as "7:15 AM".
export function showTime(value) {
  if (value === null || value === undefined || value === '') return '';
  const text = String(value);
  let hours;
  let mins;
  if (/^\d{1,4}$/.test(text)) {
    hours = Math.floor(Number(text) / 60);
    mins = Number(text) % 60;
  } else {
    const parts = text.match(/^(\d{1,2}):(\d{2})/);
    if (!parts) return text;
    hours = Number(parts[1]);
    mins = Number(parts[2]);
  }
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${suffix}`;
}
