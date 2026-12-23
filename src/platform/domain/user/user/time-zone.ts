import * as v from 'valibot';

/**
 * Имена из базы IANA, уже проверенные `Intl`: он дорог, а пояс разбирается у
 * каждой записи при каждом чтении. Только канонические — их конечное число.
 */
const known = new Set<string>();

/** Регистр — как в базе IANA; псевдонимы не сводятся; неизвестное — как есть. */
const canonical = (name: string): string => {
  if (known.has(name)) return name;
  try {
    const { timeZone } = new Intl.DateTimeFormat('en-US', {
      timeZone: name,
    }).resolvedOptions();
    known.add(timeZone);
    return timeZone;
  } catch {
    return name;
  }
};

/**
 * Часовая зона — имя IANA (`Asia/Oral`, `Europe/Berlin`, `UTC`); регистр —
 * как в базе IANA (`asia/oral` → `Asia/Oral`), псевдонимы не сводятся.
 * Первая буква латинская: строка смещения (`+05:00`) — не имя. Проверка
 * `Intl` — после `transform`: JSON Schema (input) обрывается на нём, `check`
 * в неё не переводится (MAN-03).
 */
export const TimeZoneVo = v.pipe(
  v.string(),
  v.description('Часовая зона (имя IANA)'),
  v.regex(/^[A-Za-z]/),
  v.transform(canonical),
  v.check((name) => known.has(name)),
);

export type TimeZoneVo = v.InferOutput<typeof TimeZoneVo>;
