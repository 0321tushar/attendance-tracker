export function formatLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(dateStr, offsetDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + offsetDays);
  return formatLocalDate(dt);
}

export function isWeekend(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const day = new Date(y, m - 1, d).getDay();
  return day === 0 || day === 6;
}

export function determineCheckInStatus(checkInDate, shiftStart = '09:30', graceMinutes = 15) {
  const [hours, minutes] = shiftStart.split(':').map(Number);
  const cutoff = new Date(checkInDate);
  cutoff.setHours(hours || 9, (minutes || 0) + Number(graceMinutes || 0), 0, 0);
  return checkInDate > cutoff ? 'late' : 'present';
}

export function calculateWorkMinutes(checkInIso, checkOutIso) {
  if (!checkInIso || !checkOutIso) return 0;
  const start = new Date(checkInIso).getTime();
  const end = new Date(checkOutIso).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
  return Math.round((end - start) / 60000);
}
