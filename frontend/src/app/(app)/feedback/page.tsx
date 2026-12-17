import { FeedbackByProperty } from './by-property';
import { PageAi } from '@/components/page-ai';
import { UploadSection } from '../_uploads/upload-section';

const HINT = 'Thought Metrics export (Excel or CSV preferred, PDF accepted) and the period it covers.';

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  return (
    <UploadSection
      source="thoughtmetrics"
      path="/feedback"
      title="Customer Feedback"
      subtitle="Thought Metrics survey reports, one per property, uploaded by the VGP team"
      uploadPerm="feedback.upload"
      viewPerm="feedback.view"
      reportTypes={[
        { value: 'survey_responses', label: 'Survey responses' },
        { value: 'nps_summary', label: 'NPS / summary report' },
        { value: 'other', label: 'Other report' },
      ]}
      companies={['Wonder World', 'Ice Rink', 'Velocity']}
      slots={[
        { company: 'Wonder World', title: 'Wonder World report', hint: `Upload the Wonder World (park) ${HINT}` },
        { company: 'Ice Rink', title: 'Ice Rink report', hint: `Upload the Ice Rink ${HINT}` },
        { company: 'Velocity', title: 'Velocity report', hint: `Upload the Velocity ${HINT}` },
      ]}
      top={
        <>
          <PageAi page="feedback" title="AI analysis of visitor feedback" />
          <FeedbackByProperty selected={p} />
        </>
      }
      hint={HINT}
      emptyText="No feedback reports uploaded yet. Upload one report each for Wonder World, Ice Rink and Velocity above."
    />
  );
}
