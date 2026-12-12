import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Badge, Button, Card, Chip, ErrorNote, Input, Loading, T } from '@/components/ui';
import {
  useFeedback,
  useActiveSanctions,
  useCloseReport,
  useDecideAppeal,
  useDismissReport,
  useIdQueue,
  useLiftSanction,
  useOpenAppeals,
  useOtherReports,
  usePeopleSearch,
  useReleaseMedical,
  useRemoveMessage,
  useReviewId,
  useStaffBan,
  useShareTotals,
  useStaffLog,
  useVoidStrike,
  type IdReview,
  type OtherReport,
  type ShareTotal,
  type StaffAppeal,
  type StaffSanction,
} from '@/lib/api';
import { shortDate, timeAgo } from '@/lib/format';
import type { Profile } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

// ---------------------------------------------------------------------------
// shared bits
// ---------------------------------------------------------------------------

export function QueueTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <View style={{ gap: space[2] }}>
      <T v="h1" accessibilityRole="header">
        {title}
      </T>
      <T tone="text2">{sub}</T>
    </View>
  );
}

function NoteInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <Input
      accessibilityLabel="Note for the log"
      placeholder={placeholder ?? 'Note for the log'}
      value={value}
      onChangeText={onChange}
      maxLength={1000}
    />
  );
}

function States({ loading, error, empty, emptyText }: { loading: boolean; error?: string | null; empty: boolean; emptyText: string }) {
  return (
    <>
      {loading ? <Loading /> : null}
      <ErrorNote message={error} />
      {!loading && empty ? <T tone="text2">{emptyText}</T> : null}
    </>
  );
}

const ok = (note: string) => note.trim().length >= 3;

// ---------------------------------------------------------------------------
// reports on treks, people and messages
// ---------------------------------------------------------------------------

export function OtherReports() {
  const reports = useOtherReports(true);
  return (
    <>
      <QueueTitle
        title="Reported treks, people and messages"
        sub="Close a report once you have dealt with it, or dismiss it. Removing a message deletes it and keeps a copy in the log. Ban only for safety or fraud."
      />
      <States loading={reports.isLoading} error={reports.error?.message} empty={reports.data?.length === 0} emptyText="No open reports." />
      {(reports.data ?? []).map((r) => (
        <OtherReportRow key={r.report_id} report={r} />
      ))}
    </>
  );
}

function OtherReportRow({ report: r }: { report: OtherReport }) {
  const close = useCloseReport();
  const dismiss = useDismissReport();
  const removeMessage = useRemoveMessage();
  const ban = useStaffBan();
  const [note, setNote] = useState('');
  const busy = close.isPending || dismiss.isPending || removeMessage.isPending || ban.isPending;
  const error = close.error?.message ?? dismiss.error?.message ?? removeMessage.error?.message ?? ban.error?.message;
  const subject = r.subject_id;
  const what = !subject ? `Unavailable ${r.target_type} · ${r.target_id}` : r.target_type === 'event' ? `Trek "${r.event_title}" by ${r.subject_name}` : r.target_type === 'user' ? r.subject_name : `Message by ${r.subject_name}`;

  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <View style={{ gap: 2 }}>
        <T v="h3">{what}</T>
        <T v="small" tone="text2">
          Reported by {r.reporter_name} {timeAgo(r.reported_at)}
          {r.target_type === 'message' && r.event_title ? ` · on ${r.event_title}` : ''}
        </T>
      </View>
      <T>
        <T v="strong">Reason: </T>
        {r.reason}
      </T>
      {r.body ? (
        <T tone="text2" numberOfLines={4}>
          &ldquo;{r.body}&rdquo;
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space[4], flexWrap: 'wrap' }}>
        {r.event_id ? <SmallLink href={`/t/${r.event_id}`} label="Open the trek" /> : null}
        {subject ? <SmallLink href={`/u/${subject}`} label={`See ${r.subject_name}'s profile`} /> : null}
      </View>
      <NoteInput value={note} onChange={setNote} placeholder="Note for the log. Needed for every action." />
      <ErrorNote message={error} />
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        {subject && r.target_type === 'message' && Number.isSafeInteger(Number(r.target_id)) ? (
          <Button
            label="Remove message"
            size="sm"
            variant="danger"
            disabled={busy || !ok(note)}
            onPress={() => removeMessage.mutate({ messageId: Number(r.target_id), reason: note.trim() })}
          />
        ) : null}
        <Button label="Dealt with" size="sm" disabled={busy || !ok(note)} onPress={() => close.mutate({ reportId: r.report_id, note: note.trim() })} />
        <Button label="Dismiss" size="sm" variant="secondary" disabled={busy} onPress={() => dismiss.mutate({ reportId: r.report_id, note: note.trim() })} />
        {subject && r.subject_name ? (
          <>
            <Button
              label={`Ban ${r.subject_name.split(' ')[0]} (safety)`}
              size="sm"
              variant="ghost"
              disabled={busy || !ok(note)}
              onPress={() => ban.mutate({ userId: subject, cause: 'safety', note: note.trim() })}
            />
            <Button
              label="Ban (fraud)"
              size="sm"
              variant="ghost"
              disabled={busy || !ok(note)}
              onPress={() => ban.mutate({ userId: subject, cause: 'fraud', note: note.trim() })}
            />
          </>
        ) : null}
      </View>
    </Card>
  );
}

function SmallLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href as never}>
      <T v="small" tone="text2" style={{ textDecorationLine: 'underline' }}>
        {label}
      </T>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// strikes and bans
// ---------------------------------------------------------------------------

const KIND: Record<StaffSanction['kind'], string> = {
  warning: 'Warning',
  block: '30-day block',
  ban: 'Ban',
  guide_suspended: 'Guide suspended',
};

const REASON = { no_show: 'No-show', late_drop_out: 'Left after reconfirming', late_cancel: 'Late cancellation' } as const;

export function Penalties() {
  const sanctions = useActiveSanctions(true);
  return (
    <>
      <QueueTitle
        title="Strikes and bans"
        sub="Penalties in force. Lifting one ends it; voiding a Strike also lifts what it caused. Ban straight away only for safety or fraud."
      />
      <BanSomeone />
      <States loading={sanctions.isLoading} error={sanctions.error?.message} empty={sanctions.data?.length === 0} emptyText="Nothing in force." />
      {(sanctions.data ?? []).map((s) => (
        <SanctionRow key={s.id} sanction={s} />
      ))}
    </>
  );
}

function SanctionRow({ sanction: s }: { sanction: StaffSanction }) {
  const lift = useLiftSanction();
  const voidStrike = useVoidStrike();
  const [note, setNote] = useState('');
  const who = s.person?.name ?? (s.guide ? `${s.guide.name} (guide)` : 'Someone');
  const busy = lift.isPending || voidStrike.isPending;

  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
        <T v="h3">{who}</T>
        <Badge label={KIND[s.kind]} tone={s.kind === 'warning' ? 'amber' : 'red'} />
        {s.cause !== 'reliability' ? <Badge label={s.cause} tone="neutral" /> : null}
        {s.appeal ? <Badge label={`Appeal ${s.appeal.status}`} tone="blue" /> : null}
      </View>
      <T v="small" tone="text2">
        {s.strike ? `${REASON[s.strike.reason]}${s.strike.event ? ` on ${s.strike.event.title}` : ''}` : s.note || 'Staff decision'} ·{' '}
        {shortDate(s.created_at.slice(0, 10))}
        {s.ends_at ? ` · until ${shortDate(s.ends_at.slice(0, 10))}` : ''}
      </T>
      <NoteInput value={note} onChange={setNote} />
      <ErrorNote message={lift.error?.message ?? voidStrike.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button label="Lift" size="sm" variant="secondary" disabled={busy || !ok(note)} onPress={() => lift.mutate({ sanctionId: s.id, note: note.trim() })} />
        {s.strike && !s.strike.voided_at ? (
          <Button label="Void the strike" size="sm" variant="ghost" disabled={busy || !ok(note)} onPress={() => voidStrike.mutate({ strikeId: s.strike!.id, note: note.trim() })} />
        ) : null}
      </View>
    </Card>
  );
}

function BanSomeone() {
  const ban = useStaffBan();
  const [person, setPerson] = useState<Profile | null>(null);
  const [note, setNote] = useState('');
  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <T v="h3">Ban someone</T>
      <PersonPicker person={person} onPick={setPerson} />
      {person ? (
        <>
          <NoteInput value={note} onChange={setNote} placeholder="What happened? The person sees this." />
          <ErrorNote message={ban.error?.message} />
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            {(['safety', 'fraud'] as const).map((cause) => (
              <Button
                key={cause}
                label={`Ban for ${cause}`}
                size="sm"
                variant="danger"
                disabled={ban.isPending || !ok(note)}
                onPress={() =>
                  ban.mutate(
                    { userId: person.id, cause, note: note.trim() },
                    {
                      onSuccess: () => {
                        setPerson(null);
                        setNote('');
                      },
                    },
                  )
                }
              />
            ))}
          </View>
        </>
      ) : null}
    </Card>
  );
}

function PersonPicker({ person, onPick }: { person: Profile | null; onPick: (p: Profile | null) => void }) {
  const [q, setQ] = useState('');
  const people = usePeopleSearch(q, !person);
  if (person) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <Avatar person={person} size={32} />
        <T v="strong" style={{ flex: 1 }}>
          {person.name}
        </T>
        <Button label="Change" size="sm" variant="ghost" onPress={() => onPick(null)} />
      </View>
    );
  }
  return (
    <View style={{ gap: space[2] }}>
      <Input accessibilityLabel="Find a person by name" placeholder="Find a person by name" value={q} onChangeText={setQ} />
      {(people.data ?? []).map((p) => (
        <Pressable key={p.id} accessibilityRole="button" onPress={() => onPick(p)} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: 4 }}>
          <Avatar person={p} size={28} />
          <T>{p.name}</T>
        </Pressable>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// appeals
// ---------------------------------------------------------------------------

export function Appeals() {
  const appeals = useOpenAppeals(true);
  return (
    <>
      <QueueTitle title="Appeals" sub="One per decision. Overturning lifts the penalty and voids the Strike behind it. The person sees your note." />
      <States loading={appeals.isLoading} error={appeals.error?.message} empty={appeals.data?.length === 0} emptyText="No open appeals." />
      {(appeals.data ?? []).map((a) => (
        <AppealRow key={a.id} appeal={a} />
      ))}
    </>
  );
}

function AppealRow({ appeal: a }: { appeal: StaffAppeal }) {
  const decide = useDecideAppeal();
  const [note, setNote] = useState('');
  const s = a.sanction;
  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
        <T v="h3">{a.person?.name ?? 'Someone'}</T>
        <Badge label={KIND[s.kind]} tone={s.kind === 'warning' ? 'amber' : 'red'} />
      </View>
      <T v="small" tone="text2">
        {s.strike ? `${REASON[s.strike.reason]}${s.strike.event ? ` on ${s.strike.event.title}` : ''}` : `Staff decision (${s.cause}): ${s.note}`} · appealed{' '}
        {timeAgo(a.created_at)}
      </T>
      <T>&ldquo;{a.body}&rdquo;</T>
      {a.person ? <SmallLink href={`/u/${a.person.id}`} label="See their profile" /> : null}
      <NoteInput value={note} onChange={setNote} placeholder="Your answer. The person sees it." />
      <ErrorNote message={decide.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label="Overturn" size="sm" disabled={decide.isPending || !ok(note)} onPress={() => decide.mutate({ appealId: a.id, overturn: true, note: note.trim() })} />
        <Button
          label="Uphold"
          size="sm"
          variant="secondary"
          disabled={decide.isPending || !ok(note)}
          onPress={() => decide.mutate({ appealId: a.id, overturn: false, note: note.trim() })}
        />
      </View>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Medical Info release
// ---------------------------------------------------------------------------

export function MedicalRelease() {
  const t = useTheme();
  const release = useReleaseMedical();
  const [person, setPerson] = useState<Profile | null>(null);
  const [who, setWho] = useState('');
  const [why, setWhy] = useState('');

  return (
    <>
      <QueueTitle
        title="Release medical info"
        sub="Only when an emergency contact or a rescue service asks. Check who they are first. Every release is logged and the person is told."
      />
      <Card style={{ padding: space[5], gap: space[3] }}>
        <PersonPicker
          person={person}
          onPick={(p) => {
            setPerson(p);
            release.reset();
          }}
        />
        {person ? (
          <>
            <Input accessibilityLabel="Who asked" placeholder="Who asked: name, and emergency contact or rescue service" value={who} onChangeText={setWho} maxLength={200} />
            <NoteInput value={why} onChange={setWhy} placeholder="Why it is needed" />
            <ErrorNote message={release.error?.message} />
            {release.data ? (
              <View style={{ backgroundColor: t.amberBg, borderRadius: radius.md, padding: space[4], gap: 2 }}>
                <T v="strong">{person.name}</T>
                <T>{release.data}</T>
              </View>
            ) : (
              <Button
                label="Release and log"
                size="sm"
                variant="danger"
                style={{ alignSelf: 'flex-start' }}
                disabled={release.isPending || !ok(who) || !ok(why)}
                onPress={() => release.mutate({ userId: person.id, requestedBy: who.trim(), note: why.trim() })}
              />
            )}
          </>
        ) : null}
      </Card>
    </>
  );
}

// ---------------------------------------------------------------------------
// citizenship cards
// ---------------------------------------------------------------------------

export function IdCards() {
  const queue = useIdQueue(true);
  return (
    <>
      <QueueTitle
        title="Citizenship cards"
        sub="Check the card is real and matches the person. Confirm the photo is deleted after you decide. We keep only the result, you, the date and the last 4 characters."
      />
      <States loading={queue.isLoading} error={queue.error?.message} empty={queue.data?.length === 0} emptyText="No cards waiting." />
      {(queue.data ?? []).map((r) => (
        <IdRow key={r.id} review={r} />
      ))}
    </>
  );
}

function IdRow({ review: r }: { review: IdReview }) {
  const decide = useReviewId();
  const [partial, setPartial] = useState('');
  const [note, setNote] = useState('');
  const pending = r.status === 'pending';

  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <View style={{ gap: 2 }}>
        <T v="h3">{r.person?.name ?? 'Someone'}</T>
        <T v="small" tone="text2">
          Sent {timeAgo(r.created_at)}
          {pending ? '' : ` · ${r.status}, photo not deleted yet`}
        </T>
      </View>
      {pending && r.image ? <Image source={{ uri: r.image }} style={{ width: '100%', aspectRatio: 1.6, borderRadius: 8 }} contentFit="contain" /> : null}
      {pending ? (
        <>
          <Input
            accessibilityLabel="Last 4 characters of the citizenship number"
            placeholder="Last 4 characters of the citizenship number"
            value={partial}
            onChangeText={setPartial}
            maxLength={4}
            autoCapitalize="characters"
          />
          <NoteInput value={note} onChange={setNote} placeholder="Note. Needed to reject; the person sees it." />
        </>
      ) : null}
      <ErrorNote message={decide.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        {pending ? (
          <>
            <Button
              label="Verified"
              size="sm"
              disabled={decide.isPending || partial.trim().length !== 4}
              onPress={() => decide.mutate({ review: r, approve: true, partial: partial.trim(), note: note.trim() })}
            />
            <Button
              label="Reject"
              size="sm"
              variant="danger"
              disabled={decide.isPending || !ok(note)}
              onPress={() => decide.mutate({ review: r, approve: false, partial: '', note: note.trim() })}
            />
          </>
        ) : (
          <Button label="Delete photo" size="sm" variant="danger" loading={decide.isPending} onPress={() => decide.mutate({ review: r, approve: null, partial: '', note: '' })} />
        )}
      </View>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// the log
// ---------------------------------------------------------------------------

export function StaffLog() {
  const log = useStaffLog(true);
  return (
    <>
      <QueueTitle title="Log" sub="Every staff action, newest first." />
      <States loading={log.isLoading} error={log.error?.message} empty={log.data?.length === 0} emptyText="Nothing logged yet." />
      <View style={{ gap: space[3] }}>
        {(log.data ?? []).map((a) => (
          <View key={a.id} style={{ gap: 2 }}>
            <T v="small">
              <T v="small" tone="text">
                {a.staff?.name ?? 'Staff'}
              </T>{' '}
              <T v="small" tone="text2">
                {a.action.replace(/_/g, ' ')} · {a.target_type} {a.target_id.slice(0, 12)} · {timeAgo(a.created_at)}
              </T>
            </T>
            {a.note ? (
              <T v="small" tone="text3">
                {a.note}
              </T>
            ) : null}
          </View>
        ))}
      </View>
    </>
  );
}

const NOTE_KIND = { idea: 'Idea', problem: 'Problem', other: 'Other' } as const;

/** What people asked for or said is broken, sent from the "Suggest a feature" page. */
export function FeedbackNotes() {
  const notes = useFeedback(true);
  return (
    <>
      <QueueTitle title="Notes from people" sub="Feature requests and problems, newest first." />
      <States loading={notes.isLoading} error={notes.error?.message} empty={notes.data?.length === 0} emptyText="Nobody has written yet." />
      <View style={{ gap: space[4] }}>
        {(notes.data ?? []).map((n) => (
          <View key={n.id} style={{ gap: 2 }}>
            <T v="small" tone="text2">
              {NOTE_KIND[n.kind]} · {n.profile?.name ?? 'Someone'} · {timeAgo(n.created_at)}
            </T>
            <T>{n.body}</T>
          </View>
        ))}
      </View>
    </>
  );
}

// ---------------------------------------------------------------------------
// sharing
// ---------------------------------------------------------------------------

const CHANNEL_NAME: Record<ShareTotal['channel'], string> = {
  ig_story: 'Instagram story',
  fb_story: 'Facebook story',
  fb_group: 'Facebook group',
  link: 'Copied link',
  other: 'Other apps',
};

const count = (n: number | string, one: string, many: string) => `${n} ${Number(n) === 1 ? one : many}`;

export function ShareTotals() {
  const totals = useShareTotals(true);
  const rows = totals.data ?? [];
  // Opening the share sheet makes a link for every channel, so most rows are
  // links nobody has followed yet. Show the ones that brought someone in.
  const active = rows.filter((r) => Number(r.visits) + Number(r.signups) + Number(r.join_requests) > 0);
  const quiet = rows.length - active.length;
  const sum = (k: 'visits' | 'signups' | 'join_requests') => rows.reduce((n, r) => n + Number(r[k]), 0);
  const line = (v: number | string, s: number | string, j: number | string) =>
    `${count(v, 'visit', 'visits')} · ${count(s, 'sign-up', 'sign-ups')} · ${count(j, 'request to join', 'requests to join')}`;
  return (
    <>
      <QueueTitle
        title="Sharing"
        sub="What each person's shared links brought in. Visits are people opening a link (not link previews). Sign-ups and requests count once per person."
      />
      <States loading={totals.isLoading} error={totals.error?.message} empty={rows.length === 0} emptyText="Nobody has shared a trek yet." />
      {rows.length ? <T tone="text2">{line(sum('visits'), sum('signups'), sum('join_requests'))}</T> : null}
      <View style={{ gap: space[3] }}>
        {active.map((r) => (
          <View key={`${r.sharer_id ?? 'anon'}-${r.channel}`} style={{ gap: 2 }}>
            <T v="strong">
              {r.sharer_name || (r.sharer_id ? 'Someone' : 'Signed-out visitors')} · {CHANNEL_NAME[r.channel]}
            </T>
            <T v="small" tone="text2">
              {line(r.visits, r.signups, r.join_requests)} · last {timeAgo(r.last_at)}
            </T>
          </View>
        ))}
      </View>
      {quiet ? (
        <T v="small" tone="text3">
          {count(quiet, 'other link', 'other links')} made but not opened yet.
        </T>
      ) : null}
    </>
  );
}

export function Tabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: string; badge?: number }[]; value: K; onChange: (k: K) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
      {tabs.map((tab) => (
        <Chip key={tab.key} label={tab.badge ? `${tab.label} (${tab.badge})` : tab.label} selected={tab.key === value} onPress={() => onChange(tab.key)} />
      ))}
    </View>
  );
}
