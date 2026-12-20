// Printable invoice (owner: Member B). Shows the school fee, GST, and the government fee on separate lines.
// The blueprint has A build components/shared/InvoiceView.jsx and this page wrap it.
// Until A's InvoiceView exists, this page draws the invoice itself. Swap it in later.
// "Print" uses the browser's print dialog, which can Save as PDF.

import { Link, useParams } from 'react-router-dom';
import PageState from '../../components/shared/PageState';
import useLoad from '../../hooks/useLoad';
import { currentUserName } from '../../services/authService';
import { fetchPayment } from '../../services/paymentService';
import { money, dateTime } from '../../lib/bFormat';
import { buildInvoiceLines, DEFAULT_GST_RATE } from '../../lib/paymentHelpers';

const Row = ({ label, value, bold }) => (
  <div className={`flex justify-between py-2 ${bold ? 'border-t border-border font-bold text-ink' : 'text-ink'}`}>
    <span>{label}</span>
    <span>{money(value)}</span>
  </div>
);

export default function Invoice() {
  const { paymentId } = useParams();
  const { data: payment, loading, error, reload } = useLoad(() => fetchPayment(paymentId), [paymentId]);

  return (
    <PageState loading={loading} error={error} onRetry={reload}>
      {payment && <InvoiceSheet payment={payment} />}
    </PageState>
  );
}

function InvoiceSheet({ payment }) {
  const lines = buildInvoiceLines({ amount: payment.amount, govtFee: payment.govt_fee });
  const courseName = payment.courseName;

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4">
      <div className="rounded-xl bg-surface p-6 shadow print:shadow-none">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold text-primary">FirstGear Driving School</h1>
            <p className="text-sm text-muted">Pune</p>
          </div>
          <div className="text-right text-sm">
            <p className="font-semibold text-ink">Invoice {payment.invoice_no}</p>
            <p className="text-muted">
              {payment.status === 'pending'
                ? 'PENDING CASH CONFIRMATION'
                : payment.paid_at
                  ? dateTime(payment.paid_at)
                  : ''}
            </p>
          </div>
        </div>

        <div className="my-4 text-sm text-ink">
          <p>Billed to: {currentUserName()}</p>
          <p className="text-muted">
            {courseName ? `${courseName} · ` : ''}
            {payment.status === 'pending' ? 'cash pending confirmation' : `paid by ${String(payment.method || '').toUpperCase()}`}
            {payment.reference ? ` · Ref: ${payment.reference}` : ''}
          </p>
          {payment.receivedByName && (
            <p className="text-xs text-muted">Received by: {payment.receivedByName}</p>
          )}
        </div>

        <Row label="School fee (excluding GST)" value={lines.schoolFee} />
        <Row label={`GST (${Math.round(DEFAULT_GST_RATE * 100)}%)`} value={lines.gst} />
        <Row label="Government licence fee (no GST)" value={lines.govtFee} />
        <Row label={payment.status === 'pending' ? 'Total due (pending)' : 'Total paid'} value={lines.total} bold />
      </div>

      <div className="flex gap-3 print:hidden">
        <button onClick={() => window.print()} className="rounded-lg bg-primary px-5 py-2 text-white hover:bg-primary-dark">
          Print / Save as PDF
        </button>
        <Link to="/learner/payments" className="rounded-lg border border-border px-5 py-2 text-ink">
          Back
        </Link>
      </div>
    </div>
  );
}
