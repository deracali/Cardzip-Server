import { randomUUID } from 'node:crypto';

const lagosDateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export const createVtpassRequestId = (date = new Date()) => {
  const parts = Object.fromEntries(
    lagosDateTime.formatToParts(date)
      .filter(({ type }) => ['year', 'month', 'day', 'hour', 'minute'].includes(type))
      .map(({ type, value }) => [type, value]),
  );
  const timestamp = `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}`;
  return `${timestamp}${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
};
