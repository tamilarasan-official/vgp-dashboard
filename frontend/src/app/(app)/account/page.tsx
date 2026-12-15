import { apiGet } from '@/lib/api';
import { Card } from '@/components/ui';
import { PasswordForm, TwoStepForm } from './forms';

export default async function AccountPage() {
  const a = await apiGet<{ email: string; name: string; totpEnabled: boolean; recoveryCodesLeft: number }>('/auth/account');
  return (
    <main className="space-y-4 p-4 pt-0 lg:p-0">
      <p className="px-1 text-sm text-muted">Signed in as {a?.email}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Change password"><PasswordForm /></Card>
        <Card title="Two-step login"><TwoStepForm on={!!a?.totpEnabled} left={a?.recoveryCodesLeft ?? 0} /></Card>
      </div>
    </main>
  );
}
