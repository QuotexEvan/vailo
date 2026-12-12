import { ChevronLeft, ChevronRight } from '@/components/Icon';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { addDays, parseDay, toDay, today } from '@/lib/format';
import { sans, useTheme } from '@/theme';

import { T } from './ui';
import { Tap } from './Motion';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/**
 * Date range picker. First tap sets the start (and a one-day trip), a second
 * tap on a later day sets the end, a third tap starts over.
 */
export function Calendar({
  start,
  end,
  onChange,
}: {
  start: string | null;
  end: string | null;
  onChange: (start: string, end: string) => void;
}) {
  const t = useTheme();
  const first = addDays(today(), 1);
  const [cursor, setCursor] = useState(() => {
    const d = parseDay(start ?? first);
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  const lead = new Date(cursor.y, cursor.m, 1).getDay();
  const count = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length: count }, (_, i) => toDay(new Date(cursor.y, cursor.m, i + 1))),
  ];
  while (cells.length % 7) cells.push(null);

  const move = (by: number) => {
    const d = new Date(cursor.y, cursor.m + by, 1);
    setCursor({ y: d.getFullYear(), m: d.getMonth() });
  };
  const atFirstMonth = cursor.y === parseDay(first).getFullYear() && cursor.m === parseDay(first).getMonth();

  function pick(day: string) {
    if (start && end && start === end && day > start) onChange(start, day);
    else onChange(day, day);
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={styles.head}>
        <T v="label">
          {MONTHS[cursor.m]} {cursor.y}
        </T>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <Tap
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            disabled={atFirstMonth}
            onPress={() => move(-1)}
            style={[styles.nav, { backgroundColor: t.pill, opacity: atFirstMonth ? 0.35 : 1 }]}>
            <ChevronLeft size={18} color={t.text} />
          </Tap>
          <Tap
            accessibilityRole="button"
            accessibilityLabel="Next month"
            onPress={() => move(1)}
            style={[styles.nav, { backgroundColor: t.pill }]}>
            <ChevronRight size={18} color={t.text} />
          </Tap>
        </View>
      </View>

      <View style={styles.grid}>
        {WEEK.map((d, i) => (
          <View key={i} style={styles.cell}>
            <T v="micro" tone="text3">
              {d}
            </T>
          </View>
        ))}
        {cells.map((day, i) => {
          if (!day) return <View key={i} style={styles.cell} />;
          const disabled = day < first;
          const edge = day === start || day === end;
          const inside = !!start && !!end && day > start && day < end;
          return (
            <View
              key={i}
              style={[
                styles.cell,
                (inside || (edge && start !== end)) && { backgroundColor: t.pill },
                day === start && start !== end && styles.capLeft,
                day === end && start !== end && styles.capRight,
              ]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={day}
                accessibilityState={{ selected: edge, disabled }}
                disabled={disabled}
                onPress={() => pick(day)}
                style={[styles.day, edge && { backgroundColor: t.primary }]}>
                <T
                  v="small"
                  style={{
                    color: edge ? t.onPrimary : disabled ? t.text3 : t.text,
                    fontFamily: edge || day === first ? sans.semibold : sans.regular,
                  }}>
                  {parseDay(day).getDate()}
                </T>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  nav: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 40, alignItems: 'center', justifyContent: 'center' },
  capLeft: { borderTopLeftRadius: 20, borderBottomLeftRadius: 20 },
  capRight: { borderTopRightRadius: 20, borderBottomRightRadius: 20 },
  day: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
