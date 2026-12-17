import { UploadSection } from '../_uploads/upload-section';
import { TALLY_COMPANIES, TallySummary } from './summary';
import { TallyProfit } from './profit';

export default async function TallyPage({ searchParams }: { searchParams: Promise<{ company?: string; range?: string }> }) {
  const sp = await searchParams;
  const company = TALLY_COMPANIES.find((c) => c.key && c.key === sp.company)?.key;
  return (
    <UploadSection
      source="tally"
      path="/tally"
      title="Accounts (Tally)"
      subtitle="Voucher registers exported from TallyPrime, uploaded by the accounts team"
      uploadPerm="tally.upload"
      viewPerm="tally.view"
      top={
        <>
          <TallySummary company={company} range={sp.range} />
          <TallyProfit company={company} range={sp.range} />
        </>
      }
      reportTypes={[
        { value: 'register', label: 'Voucher Register (Sales, Purchase, Receipt, Payment, Contra, Journal, Notes)' },
        { value: 'daybook', label: 'Day Book' },
        { value: 'trial_balance', label: 'Trial Balance' },
        { value: 'bills_receivable', label: 'Bills Receivable' },
        { value: 'bills_payable', label: 'Bills Payable' },
        { value: 'other', label: 'Other report' },
      ]}
      companies={['VGP Promoters Private Limited', 'VGP Madras Canteen LLP']}
      hint="Daily: in Tally open each register (Sales, Purchase, Receipt, Payment, Contra, Journal, Debit/Credit Note) for both companies, set the period from the day after the last date shown below up to today, export to Excel (.xlsx) and upload all files together. Company, register and period are read from the file."
      emptyText="No Tally reports uploaded yet. The accounts team's daily uploads will appear here."
    />
  );
}
