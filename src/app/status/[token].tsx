import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Page } from '@/components/Page';
import { NO_SIGNAL_NOTE, ago, byLine } from '@/components/SafetySection';
import { TopBar } from '@/components/TopBar';
import { Card, Empty, Loading, T } from '@/components/ui';
import { useStatus } from '@/lib/api';
import { region as regionOf } from '@/lib/catalog';
import { clock, rangeLabel } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';

/** The page behind a status link, for an Emergency Contact. No sign-in. */
export default function StatusPage() {
  const t = useTheme();
  const { token } = useLocalSearchParams<{ token: string }>();
  const status = useStatus(token);
  const v = status.data;

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Check-ins" />
      <Page maxWidth={560}>
        {status.isLoading ? (
          <Loading />
        ) : v?.left_group ? (
          <Empty title={`${v.first_name} is no longer on this trek`} body={v.title} />
        ) : !v ? (
          <Empty title="This link doesn't work" body="It may have expired. Links expire the day after the trek ends." />
        ) : (
          <View style={{ gap: space[5] }}>
            <View style={{ gap: space[1] }}>
              <T v="eyebrow" tone="text3">
                Check-ins
              </T>
              <T v="h1" accessibilityRole="header">
                {v.first_name} on {v.title}
              </T>
              <T tone="text2">
                {rangeLabel(v.start_date, v.end_date)} · {regionOf(v.region).name}, starting at {v.start_point}
              </T>
              {v.status === 'cancelled' ? (
                <T v="strong" tone="red">
                  This trek was cancelled.
                </T>
              ) : null}
            </View>
            <View style={{ backgroundColor: t.pill, borderRadius: radius.md, padding: space[4] }}>
              <T v="small" tone="text2">
                {NO_SIGNAL_NOTE}
              </T>
            </View>
            {v.check_ins.length === 0 ? (
              <Card style={{ padding: space[5] }}>
                <T v="strong">No check-ins yet</T>
                <T v="small" tone="text2">
                  Check-ins start on the first day of the trek.
                </T>
              </Card>
            ) : (
              <View style={{ gap: space[3] }}>
                {v.check_ins.map((c, i) => (
                  <Card key={c.at} style={{ padding: space[4], gap: 2, borderColor: i === 0 ? t.green : t.border }}>
                    <T v={i === 0 ? 'h3' : 'strong'}>
                      {i === 0 ? 'Last check-in: ' : ''}OK, {ago(c.at)}
                    </T>
                    <T v="small" tone="text2">
                      {new Date(c.at).toDateString()} at {clock(c.at)} · {v.first_name} {byLine(c)}
                    </T>
                    {c.note ? <T v="small">{c.note}</T> : null}
                  </Card>
                ))}
              </View>
            )}
          </View>
        )}
      </Page>
    </View>
  );
}
