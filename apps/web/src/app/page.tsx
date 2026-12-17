import { redirect } from 'next/navigation';
import { getSessionUser } from '@/server/auth';

export const dynamic = 'force-dynamic';

export default async function IndexPage() {
  const user = await getSessionUser();
  if (user) {
    redirect('/dashboard');
  }
  redirect('/login');
}
