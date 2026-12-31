import { addDays, fromKey, keyOf } from './time.js';

// Easter, then Chinese New Year, Qingming, Dragon Boat, Qixi, Mid-Autumn and Double Ninth.
// The Chinese dates are the Hong Kong Observatory's. The browser can't work them out: it gets New Year wrong in 2027 and 2030.
const MOVING = {
  2026: '0405 0217 0405 0619 0819 0925 1018',
  2027: '0328 0206 0405 0609 0808 0915 1008',
  2028: '0416 0126 0404 0528 0826 1003 1026',
  2029: '0401 0213 0404 0616 0816 0922 1016',
  2030: '0421 0203 0405 0605 0805 0912 1005',
  2031: '0413 0123 0405 0624 0824 1001 1024',
  2032: '0328 0211 0404 0612 0812 0919 1012',
  2033: '0417 0131 0404 0601 0801 0908 1001',
  2034: '0409 0219 0405 0620 0820 0927 1020',
  2035: '0325 0208 0405 0610 0810 0916 1009',
  2036: '0413 0128 0404 0530 0828 1004 1027',
  2037: '0405 0215 0404 0618 0817 0924 1017',
  2038: '0425 0204 0405 0607 0807 0913 1007',
  2039: '0410 0124 0405 0527 0826 1002 1026',
  2040: '0401 0212 0404 0614 0814 0920 1014',
  2041: '0421 0201 0404 0603 0803 0910 1003',
  2042: '0406 0122 0404 0622 0822 0928 1022',
  2043: '0329 0210 0405 0611 0811 0917 1011',
  2044: '0417 0130 0404 0531 0731 1005 1029',
  2045: '0409 0217 0404 0619 0819 0925 1018',
};

// China's days off around its public holidays. The government announces them on www.gov.cn every November for the next year.
const CHINA_OFF = {
  2027: '0101-0103 0205-0213 0403-0405 0501-0505 0609-0609 0915-0915 1001-1007',
};

const on = (year, day) => `${year}-${day.slice(0, 2)}-${day.slice(2)}`;
/** Such as the second Monday in October: (2027, 10, 1, 2). Sunday is 0. */
const nth = (year, month, weekday, n) => keyOf(new Date(year, month - 1, 7 * n - 6 + ((weekday - new Date(year, month - 1, 1).getDay() + 7) % 7)));
/** "off" tells whether most people have the day off. */
const holiday = (first, title, off = false) => ({ title, first, last: first, off });

function inUs(year) {
  const [easter] = MOVING[year]?.split(' ') ?? [];
  const found = [
    holiday(on(year, '0101'), 'New Year\u2019s Day', true),
    holiday(nth(year, 1, 1, 3), 'Martin Luther King Jr. Day', true),
    holiday(on(year, '0214'), 'Valentine\u2019s Day'),
    holiday(nth(year, 2, 1, 3), 'Presidents\u2019 Day', true),
    holiday(nth(year, 5, 0, 2), 'Mother\u2019s Day'),
    holiday(addDays(nth(year, 6, 1, 1), -7), 'Memorial Day', true),
    holiday(on(year, '0619'), 'Juneteenth', true),
    holiday(nth(year, 6, 0, 3), 'Father\u2019s Day'),
    holiday(on(year, '0704'), 'Independence Day', true),
    holiday(nth(year, 9, 1, 1), 'Labor Day', true),
    holiday(nth(year, 10, 1, 2), 'Columbus Day, Indigenous Peoples\u2019 Day', true),
    holiday(on(year, '1031'), 'Halloween'),
    holiday(on(year, '1111'), 'Veterans Day', true),
    holiday(nth(year, 11, 4, 4), 'Thanksgiving', true),
    holiday(on(year, '1225'), 'Christmas Day', true),
  ];
  if (easter) found.push(holiday(on(year, easter), 'Easter'));
  // When a public holiday falls on a weekend, the nearest weekday is off.
  for (const { first, title, off } of [...found]) {
    const weekday = fromKey(first).getDay();
    if (off && weekday % 6 === 0) found.push(holiday(addDays(first, weekday ? -1 : 1), `Day off for ${title}`, true));
  }
  return found;
}

function inChina(year) {
  const found = [holiday(on(year, '0101'), 'New Year\u2019s Day', true), holiday(on(year, '0501'), 'Labor Day', true), holiday(on(year, '1001'), 'National Day', true)];
  if (MOVING[year]) {
    const [, newYear, qingming, dragonBoat, qixi, midAutumn, doubleNinth] = MOVING[year].split(' ').map((day) => on(year, day));
    found.push(
      holiday(addDays(newYear, -1), 'Chinese New Year\u2019s Eve', true),
      holiday(newYear, 'Chinese New Year', true),
      holiday(addDays(newYear, 14), 'Lantern Festival'),
      holiday(qingming, 'Qingming Festival', true),
      holiday(dragonBoat, 'Dragon Boat Festival', true),
      holiday(qixi, 'Qixi Festival'),
      holiday(midAutumn, 'Mid-Autumn Festival', true),
      holiday(doubleNinth, 'Double Ninth Festival'),
    );
  }
  for (const days of CHINA_OFF[year]?.split(' ') ?? []) {
    const around = days.split('-').map((day) => on(year, day));
    // Days without a holiday of their own become one entry, as long as they follow each other.
    let rest = null;
    for (let day = around[0]; day <= around[1]; day = addDays(day, 1)) {
      const named = found.filter((h) => h.off && h.first === day);
      for (const h of named) h.around = around;
      if (named.length) rest = null;
      else if (rest) rest.last = day;
      else found.push((rest = { ...holiday(day, 'Days off in China', true), around, rest: true }));
    }
  }
  return found;
}

/** The holidays between two days. "of" lists their countries, "around" is the first and last day of the break they belong to, and "rest" marks its other days. */
export function holidays(from, to, { usHolidays, chinaHolidays }) {
  const found = new Map();
  const add = (country, list) => {
    for (const h of list) {
      const same = found.get(h.first + h.title);
      if (same) Object.assign(same, { of: [...same.of, country], around: h.around });
      else found.set(h.first + h.title, { ...h, of: [country] });
    }
  };
  // One year more, because its New Year's Day can be a day off in December.
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)) + 1; year++) {
    if (usHolidays) add('us', inUs(year));
    if (chinaHolidays) add('china', inChina(year));
  }
  return [...found.values()].filter((h) => h.last >= from && h.first < to);
}
