import { useRef, useState } from 'react';
import { api } from '../api.js';

export default function UploadPanel({ onImported }) {
  const inputRef = useRef();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  async function handleFiles(files) {
    if (!files?.length) return;
    setBusy(true);
    setMsg(null);
    try {
      const { results } = await api.import(files);
      const ok = results.filter((r) => !r.error);
      const errs = results.filter((r) => r.error);
      const parts = ok.map((r) => `${r.broker}: ${r.count}${r.needsReview ? ` (${r.needsReview} to review)` : ''}`);
      setMsg({
        type: errs.length ? 'warn' : 'ok',
        text: `Imported ${parts.join(', ')}${errs.length ? ` · Errors: ${errs.map((e) => e.file + ': ' + e.error).join('; ')}` : ''}`,
      });
      onImported?.();
    } catch (e) {
      setMsg({ type: 'err', text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); handleFiles(e.dataTransfer.files); }}
      className="bg-white rounded-xl border border-dashed border-gray-300 p-4 text-center"
    >
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <p className="text-sm text-gray-600">
        Drop your <b>Zerodha</b> and/or <b>Groww</b> Excel exports here, or{' '}
        <button onClick={() => inputRef.current?.click()} className="text-blue-600 font-medium hover:underline" disabled={busy}>
          browse
        </button>
        . Broker is auto-detected.
      </p>
      {busy && <p className="text-sm text-blue-600 mt-2">Parsing & matching…</p>}
      {msg && (
        <p className={`text-sm mt-2 ${msg.type === 'err' ? 'text-red-600' : msg.type === 'warn' ? 'text-amber-600' : 'text-emerald-600'}`}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
