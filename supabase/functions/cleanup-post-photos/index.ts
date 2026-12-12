import { createClient } from 'npm:@supabase/supabase-js@2.86.0';

// Only the scheduled job can invoke this. Never accept paths or dates from callers.
Deno.serve(async (req) => {
  const secret = Deno.env.get('PHOTO_CLEANUP_SECRET');
  if (req.method !== 'POST' || !secret || secret.length < 32 ||
      req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response(null, { status: 403 });
  }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.rpc('expired_post_photos');
  if (error) return new Response('Could not read pending deletions', { status: 500 });
  const paths = (data ?? []).map((row: { path: string }) => row.path);
  if (!paths.length) return Response.json({ deleted: 0 });
  const result = await db.storage.from('posts').remove(paths);
  if (result.error) return new Response('Storage deletion failed', { status: 502 });
  return Response.json({ deleted: result.data.length });
});
