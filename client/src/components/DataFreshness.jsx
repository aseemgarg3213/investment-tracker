// Per-broker "holdings as-on" date, so a stale upload is obvious at a glance.
// Reads the statement_date embedded in each broker's export (reconciled summary).

const BROKER_LABEL = { zerodha: 'Zerodha', groww: 'Groww' };

function fmt(d) {
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function ageInfo(dateStr) {
  const days = Math.floor((Date.now() - new Date(dateStr).getTime()) / 86400000);
  let tone = 'text-emerald-600 bg-emerald-50 border-emerald-200';
  let warn = '';
  if (days > 60) { tone = 'text-red-700 bg-red-50 border-red-200'; warn = ' — stale, re-upload'; }
  else if (days > 30) { tone = 'text-amber-700 bg-amber-50 border-amber-200'; warn = ' — getting old'; }
  const rel = days <= 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
  return { tone, label: `${rel}${warn}` };
}

export default function DataFreshness({ brokerSummaries }) {
  if (!brokerSummaries?.length) return null;

  // One date per broker (statement dates match across a broker's segments).
  const byBroker = {};
  for (const s of brokerSummaries) {
    if (!byBroker[s.broker]) byBroker[s.broker] = { date: s.statement_date, importedAt: s.imported_at };
    else if (!byBroker[s.broker].date && s.statement_date) byBroker[s.broker].date = s.statement_date;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-gray-400 uppercase tracking-wide">Holdings as of</span>
      {Object.entries(byBroker).map(([broker, info]) => {
        const label = BROKER_LABEL[broker] || broker;
        if (!info.date) {
          return (
            <span key={broker} className="px-2 py-1 rounded border border-gray-200 bg-gray-50 text-gray-500">
              {label}: date not captured — re-upload to populate
            </span>
          );
        }
        const { tone, label: age } = ageInfo(info.date);
        return (
          <span key={broker} className={`px-2 py-1 rounded border ${tone}`} title={`Imported ${info.importedAt || '?'}`}>
            <b>{label}:</b> {fmt(info.date)} <span className="opacity-80">({age})</span>
          </span>
        );
      })}
    </div>
  );
}
