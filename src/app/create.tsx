import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { View } from 'react-native';

import { EventForm } from '@/components/EventForm';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Loading } from '@/components/ui';
import { requestId, useCreateEvent } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function Create() {
  const { userId, needsProfile, ready } = useAuth();
  const draft = useMemo(() => ({ key: requestId(), posted: new Map<string, string>() }), []);
  const create = useCreateEvent(draft);

  useEffect(() => {
    if (ready && !userId) router.replace('/sign-in?next=create');
  }, [ready, userId]);

  if (!userId || needsProfile) return <Loading />;

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Host a trek" />
      <Page maxWidth={1120} footer={false}>
        <EventForm key={userId}
          userId={userId}
          submitLabel="Post trek"
          pending={create.isPending}
          serverError={create.error?.message}
          onSubmit={(values, meeting) =>
            create.mutate({ ...values, host_id: userId, meeting }, { onSuccess: (row) => router.replace(`/t/${row.id}`) })
          }
        />
      </Page>
    </View>
  );
}
