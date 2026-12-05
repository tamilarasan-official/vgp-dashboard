import type { Metadata } from 'next';
import Image from 'next/image';
import { LoginForm } from './login-form';
import { ThemeToggle } from '@/components/theme-toggle';

export const metadata: Metadata = { title: 'Sign in · VGP Dashboard' };

/* Decorative bars for the brand panel (not data). */
const BARS = [52, 70, 40, 46, 62, 88, 58, 96, 44, 66, 50, 74];
const SOURCES = ['Velocity · FunSquare', 'F&B · Petpooja', 'Leads · Zoho CRM', 'Staff · greytHR', 'Accounts · Tally', 'Feedback · Thought Metrics'];

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-background p-4 lg:p-8">
      <div className="absolute right-4 top-4">
        <ThemeToggle compact />
      </div>
      <div className="grid w-full max-w-5xl overflow-hidden rounded-[34px] border border-line bg-card shadow-2xl shadow-black/40 lg:grid-cols-[1.15fr_1fr]">
        {/* brand panel */}
        <section className="surface relative hidden flex-col border-r border-line p-10 lg:flex">
          <div className="flex items-center gap-4">
            <Image src="/vgp-logo.png" alt="VGP Wonder World" width={300} height={200} priority className="h-auto w-24 drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]" />
            <div className="leading-tight">
              <div className="font-semibold">VGP Wonder World</div>
              <div className="text-xs text-muted">Executive Dashboard</div>
            </div>
          </div>
          <h1 className="mt-10 text-[34px] font-light leading-tight tracking-tight">
            Every property,
            <br />
            one clear view.
          </h1>
          <p className="mt-3 max-w-sm text-sm text-muted">Revenue, F&amp;B, leads and staff from all VGP systems – updated through the day.</p>

          <div className="mt-auto pt-10">
            <div className="flex h-44 items-end gap-2" aria-hidden>
              {BARS.map((h, i) => (
                <div key={i} className={`relative flex-1 rounded-xl ${i === 7 ? 'bg-[linear-gradient(180deg,#8fbcff,#3d7cf0)]' : 'hatch border border-line'}`} style={{ height: `${h}%` }}>
                  {i !== 7 && <i className="absolute left-1/2 top-[6px] h-[3px] w-[40%] -translate-x-1/2 rounded bg-foreground/60" />}
                  {i === 7 && <span className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#cfe1ff] px-1.5 py-0.5 text-[10px] font-bold text-[#163a7a]">▲ live</span>}
                </div>
              ))}
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              {SOURCES.map((s) => (
                <span key={s} className="rounded-full border border-line bg-subtle px-3 py-1 text-[11.5px] text-muted">
                  {s}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* form */}
        <section className="flex flex-col justify-center p-8 sm:p-12">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Image src="/vgp-logo.png" alt="VGP Wonder World" width={300} height={200} priority className="h-auto w-20 drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)]" />
            <div className="leading-tight">
              <div className="font-semibold">VGP Wonder World</div>
              <div className="text-xs text-muted">Executive Dashboard</div>
            </div>
          </div>
          <h2 className="text-[28px] font-light tracking-tight">Sign in</h2>
          <p className="mt-1 text-sm text-muted">Use the email and password given by the dashboard owner.</p>
          <div className="mt-8">
            <LoginForm />
          </div>
          <p className="mt-8 text-xs text-muted">For VGP management and authorised staff only. Access depends on your role.</p>
        </section>
      </div>
    </main>
  );
}
