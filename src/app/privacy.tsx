import type { Metadata } from 'expo-router/server';
import { Block, Prose } from '@/components/Prose';
import { ContactLink } from '@/components/ContactLink';
import { T } from '@/components/ui';

// A plain-language draft. It has not been reviewed by a lawyer; see HANDOFF.md.
export function generateMetadata(): Metadata {
  return {
    title: 'Privacy · Synoh',
    description: 'What Synoh collects, who sees it, and how to have it deleted.',
  };
}

export default function Privacy() {
  return (
    <Prose title="Privacy" intro="What Synoh knows about you, who can see it, and how to have it removed.">
      <Block title="What we collect">
        Your email address, so you can sign in. What you put on your profile: name, country, photo, a short bio and your trekking experience. The treks you post, join or save. The messages, questions, photos, comments and reviews you write. Reports you make, and reports made about you.
      </Block>
      <Block title="Things we keep private">
        Some details are never shown on your profile: your gender, whether you are a Nepali citizen, your emergency contact, any identity document you send to verify your account, and the medical notes you choose to add. Identity documents are seen only by the Synoh team member who checks them.
      </Block>
      <Block title="Medical notes">
        Medical notes are optional and are not on your profile. The host and the guide of a trek you are on can read them from 3 days before it starts until it ends, so they know what to do in an emergency. You can hide them from the host, but not from the guide. Outside those days only the Synoh team can release them. Every time someone reads them it is logged, and you can see who read them and when.
      </Block>
      <Block title="Your emergency contact">
        Before a trek we email the person you named as your emergency contact. The email has the route and dates, the first names and countries of the group, the guide's name and licence number, and a link that shows your latest check-in. It never includes anyone's phone number.
      </Block>
      <Block title="Who sees what">
        Anyone, signed in or not, can see trek pages, your profile and who is going. Only people going on a trek can read its group chat. Direct messages are seen by the two people in them. Only signed-in members who can see a post can request its photo. Existing links may work briefly after access changes. Staff-removed photos are held for a 14-day appeal period, then queued for deletion. Anyone with your status link can see your latest check-in. If you leave, the link says you are no longer on the trek. It expires the day after the trek ends.
      </Block>
      <Block title="What we do not do">
        We do not sell your information, and we do not show adverts. We do not read your messages unless one is reported.
      </Block>
      <Block title="Emails we send">
        Sign-in codes, and emails about your treks: join requests, approvals, changes, cancellations and reminders. You can turn trek emails off in your profile. Sign-in codes and your emergency contact's trek plan are always sent.
      </Block>
      <Block title="Who handles it for us">
        These services handle your information only to run Synoh for us: Supabase stores it (database, sign-in and photos), Vercel serves the website, Resend sends our emails, and Sentry receives error reports when the app breaks, which can include the page you were on. The map of treks loads its map pictures from a map service (Esri), which sees your internet address when it does, as any website you visit would.
      </Block>
      <Block title="How long we keep it">
        For as long as you have an account. If you delete your account, your profile, messages and photos are removed. Records of penalties and of reports may be kept longer where that is needed to keep banned people from coming back.
      </Block>
      <Block title="Your choices">
        You can edit your profile and remove your photos and posts in the app. To get a copy of your information, to correct it, or to have your account deleted, write to us at <ContactLink subject="My information" /> and we will do it within 30 days.
      </Block>
      <T v="small" tone="text3">
        Last updated 3 December 2026. This is a draft written in plain language; a lawyer has not reviewed it yet.
      </T>
    </Prose>
  );
}
