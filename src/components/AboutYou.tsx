import { useState } from 'react';
import { View } from 'react-native';

import { ChevronDown, Minus, Plus } from '@/components/Icon';
import { Enter, Tap } from '@/components/Motion';
import { PhoneField } from '@/components/PhoneField';
import { Badge, Button, Card, Chip, ErrorNote, Field, Input, Segmented, Stepper, T } from '@/components/ui';
import { hasEmergencyContact, useMyPrivate, useUpdatePrivate } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { EXPERIENCE, FITNESS, GENDER, experienceOf } from '@/lib/catalog';
import type { Gender, ProfilePrivate } from '@/lib/types';
import { dur, ease, space, useTheme, web } from '@/theme';

// ---------------------------------------------------------------------------
// Experience: three questions. The level is worked out from the first two.
// ---------------------------------------------------------------------------

export type ExperienceAnswers = { treks: number; altitude: string; fitness: number | null };

/** Turns the typed altitude into metres, or null when empty. Returns 'bad' when it isn't a sensible height. */
export function parseAltitude(text: string): number | null | 'bad' {
  const raw = text.trim();
  if (!raw) return null;
  if (!/^(?:\d+|\d,\d{3})(?:\.0+)?$/.test(raw)) return 'bad';
  const n = Number(raw.replace(',', ''));
  return n > 8849 ? 'bad' : n;
}

export function ExperienceFields({ value, onChange }: { value: ExperienceAnswers; onChange: (v: ExperienceAnswers) => void }) {
  const t = useTheme();
  const alt = parseAltitude(value.altitude);
  const level = experienceOf(value.treks, alt === 'bad' ? null : alt);

  return (
    <View style={{ gap: space[4] }}>
      <Field label="How many multi-day treks have you done?" hint="Treks with at least one night on the trail.">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <Stepper label="One fewer" disabled={value.treks <= 0} onPress={() => onChange({ ...value, treks: value.treks - 1 })}>
            <Minus size={16} color={t.text} />
          </Stepper>
          <T v="h3" style={{ minWidth: 28, textAlign: 'center' }}>
            {value.treks}
          </T>
          <Stepper label="One more" disabled={value.treks >= 500} onPress={() => onChange({ ...value, treks: value.treks + 1 })}>
            <Plus size={16} color={t.text} />
          </Stepper>
        </View>
      </Field>
      <Field label="Highest altitude you have reached, in metres" hint="Leave empty if you are not sure.">
        <Input
          accessibilityLabel="Highest altitude in metres"
          placeholder="For example 4130"
          keyboardType="number-pad"
          value={value.altitude}
          onChangeText={(altitude) => onChange({ ...value, altitude })}
          maxLength={16}
        />
      </Field>
      <Field label="How fit are you?" hint="Shown on your profile. It doesn't change your level.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {Object.entries(FITNESS).map(([k, label]) => (
            <Chip key={k} label={label} selected={value.fitness === Number(k)} onPress={() => onChange({ ...value, fitness: Number(k) })} />
          ))}
        </View>
      </Field>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <T v="small" tone="text2">
          Your level:
        </T>
        <Badge label={EXPERIENCE[level]} tone="neutral" />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Private details: gender and Local or Visitor
// ---------------------------------------------------------------------------

export function GenderField({ value, onChange }: { value: Gender | null; onChange: (v: Gender) => void }) {
  return (
    <Field label="Gender" hint="Private. Used only for women-only treks.">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {(Object.keys(GENDER) as Gender[]).map((g) => (
          <Chip key={g} label={GENDER[g]} selected={value === g} onPress={() => onChange(g)} />
        ))}
      </View>
    </Field>
  );
}

export function LocalField({ value, onChange }: { value: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <Field label="Are you a Nepali citizen?" hint="Private. It decides which ID you verify with later.">
      <Segmented<'yes' | 'no' | ''>
        value={value == null ? '' : value ? 'yes' : 'no'}
        onChange={(v) => onChange(v === 'yes')}
        options={[
          { value: 'yes', label: 'Yes' },
          { value: 'no', label: 'No' },
        ]}
      />
    </Field>
  );
}

// ---------------------------------------------------------------------------
// Emergency contact
// ---------------------------------------------------------------------------

type Contact = Pick<ProfilePrivate, 'emergency_name' | 'emergency_relationship' | 'emergency_phone' | 'emergency_email'>;

export const emptyContact = (p?: ProfilePrivate | null): Contact => ({
  emergency_name: p?.emergency_name ?? '',
  emergency_relationship: p?.emergency_relationship ?? '',
  emergency_phone: p?.emergency_phone ?? '',
  emergency_email: p?.emergency_email ?? '',
});

/** Null when the contact is complete or fully empty, otherwise what is missing. */
export function contactProblem(c: Contact): string | null {
  const any = Object.values(c).some((v) => v.trim());
  if (!any) return null;
  if (!c.emergency_name.trim()) return "Add your emergency contact's name.";
  if (!c.emergency_phone.trim() && !c.emergency_email.trim()) return 'Add a phone number or email for your emergency contact.';
  if (!hasEmergencyContact(c)) return 'Check the phone number and email. Each one you add needs to be valid.';
  return null;
}

/** How someone knows their emergency contact. Picked from a list, saved as the label. */
export const RELATIONSHIPS = ['Parent', 'Sibling', 'Partner', 'Spouse', 'Child', 'Relative', 'Friend', 'Other'] as const;

export function EmergencyContactFields({ value, onChange }: { value: Contact; onChange: (v: Contact) => void }) {
  const { profile } = useAuth();
  const set = (k: keyof Contact) => (text: string) => onChange({ ...value, [k]: text });
  // Typed before the list existed: keep showing it until they pick another.
  const legacy = value.emergency_relationship && !(RELATIONSHIPS as readonly string[]).includes(value.emergency_relationship) ? value.emergency_relationship : null;
  return (
    <View style={{ gap: space[3] }}>
      <Field label="Name">
        <Input accessibilityLabel="Emergency contact name" value={value.emergency_name} onChangeText={set('emergency_name')} maxLength={80} />
      </Field>
      <Field label="How you know them">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[...(legacy ? [legacy] : []), ...RELATIONSHIPS].map((r) => (
            <Chip
              key={r}
              label={r}
              selected={value.emergency_relationship === r}
              onPress={() => set('emergency_relationship')(value.emergency_relationship === r ? '' : r)}
            />
          ))}
        </View>
      </Field>
      <Field label="Phone">
        <PhoneField
          accessibilityLabel="Emergency contact phone"
          value={value.emergency_phone}
          onChange={set('emergency_phone')}
          defaultCountry={profile?.country ?? 'NP'}
        />
      </Field>
      <Field label="Email">
        <Input
          accessibilityLabel="Emergency contact email"
          keyboardType="email-address"
          autoCapitalize="none"
          value={value.emergency_email}
          onChangeText={set('emergency_email')}
          maxLength={120}
        />
      </Field>
    </View>
  );
}

/** A short card that asks for an emergency contact, used where someone is about to ask to join. */
export function EmergencyContactPrompt() {
  const { userId } = useAuth();
  const mine = useMyPrivate(userId);
  const update = useUpdatePrivate(userId);
  const [contact, setContact] = useState<Contact | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Closed to begin with, so the trek page is not pushed down by a form.
  const [open, setOpen] = useState(false);

  if (!userId || mine.isLoading || hasEmergencyContact(mine.data)) return null;
  const value = contact ?? emptyContact(mine.data);

  function save() {
    const problem = contactProblem(value) ?? (value.emergency_name.trim() ? null : "Add your emergency contact's name.");
    if (problem) return setError(problem);
    setError(null);
    update.mutate(value, { onError: (e) => setError(e.message) });
  }

  return (
    <Card style={{ padding: 0 }}>
      <Tap
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        scale={0.99}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[4] }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="h3">Add an emergency contact first</T>
          <T v="small" tone="text2">
            You need one before you can ask to join.
          </T>
        </View>
        <View style={[{ transform: [{ rotate: open ? '180deg' : '0deg' }] }, web({ transitionProperty: 'transform', transitionDuration: `${dur.move}ms`, transitionTimingFunction: ease.inOut })]}>
          <ChevronDown size={20} />
        </View>
      </Tap>
      {open ? (
        <Enter style={{ paddingHorizontal: space[4], paddingBottom: space[4], gap: space[4] }}>
          <T v="small" tone="text2">
            Someone at home we can reach if something goes wrong on the trail. Only you and our team can see it.
          </T>
          <EmergencyContactFields value={value} onChange={setContact} />
          <ErrorNote message={error} />
          <Button label="Save contact" size="sm" onPress={save} loading={update.isPending} />
        </Enter>
      ) : null}
    </Card>
  );
}

