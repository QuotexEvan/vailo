import type { Metadata } from 'expo-router/server';
import { Block, Prose } from '@/components/Prose';
import { ContactLink } from '@/components/ContactLink';
import { T } from '@/components/ui';

// A plain-language draft. It has not been reviewed by a lawyer; see HANDOFF.md.
export function generateMetadata(): Metadata {
  return {
    title: 'Terms of use · Synoh',
    description: 'The rules for using Synoh.',
  };
}

export default function Terms() {
  return (
    <Prose title="Terms of use" intro="These are the rules for using Synoh. They are short on purpose. By making an account you agree to them.">
      <Block title="What Synoh is">
        Synoh introduces people who want to hike or trek together. It is not a trekking agency, a tour operator or a guide service. It does not sell trips, permits, insurance or transport, and it does not take payment for any trek.
      </Block>
      <Block title="Your trek is your responsibility">
        Every trek on Synoh is planned and run by the person who posted it and the people who join. You decide whether a trek, a group or a guide is right for you. Mountains are dangerous. Check the route, the weather, the permit rules and your own fitness yourself, and carry insurance that covers the altitude you are going to.
      </Block>
      <Block title="Who can use it">
        You must be 18 or older. Use your real name and a photo of yourself. One account per person. You may be asked to confirm your phone number and identity before you can join or host.
      </Block>
      <Block title="How to behave">
        Be honest about your experience and your plans. Turn up when you have said you will, or leave the group in good time. Do not harass, threaten or discriminate against anyone. Do not post anything illegal, sexual, hateful or misleading. Do not use Synoh to advertise, to collect people's details, or to sell trips without saying who you are.
      </Block>
      <Block title="Guides">
        A guide shown as verified has had their licence number checked against the record we were given. That is all it means. Synoh does not employ guides, does not vouch for how they work, and is not part of any agreement on fees between a guide and a group.
      </Block>
      <Block title="Money">
        Costs shown on a trek are the host's rough estimate. Any money that changes hands is between the people involved. Synoh is not a party to it and cannot get it back for you.
      </Block>
      <Block title="No-shows and penalties">
        Three days before a trek starts we ask you to confirm you are coming. Confirm within 24 hours or before midnight in Nepal at the start of departure day, whichever comes first. Otherwise your place is released. Not turning up, or dropping out after you confirmed, can be recorded against your account. Repeated cases lead to a warning, then a 30-day block, then a ban. We can also remove an account straight away for safety or fraud. You can appeal each decision once.
      </Block>
      <Block title="What you post">
        Your photos, messages and reviews stay yours. By posting them you allow Synoh to show them to other members inside the app. We can remove anything that breaks these rules, and you can report anything you think does.
      </Block>
      <Block title="No guarantees">
        Synoh is provided as it is. We do not promise that a trek will happen, that a person is who they say they are, or that the information on a trek page is correct. As far as the law allows, Synoh is not liable for injury, loss or damage that comes from a trek or from meeting someone through the app.
      </Block>
      <Block title="Leaving">
        You can stop using Synoh at any time and ask us to delete your account. We can change these terms; if the change is important we will tell you in the app before it applies.
      </Block>
      <Block title="Contact">
        Questions, problems or reports: <ContactLink subject="Synoh" />.
      </Block>
      <T v="small" tone="text3">
        Last updated 3 December 2026. This is a draft written in plain language; a lawyer has not reviewed it yet.
      </T>
    </Prose>
  );
}
