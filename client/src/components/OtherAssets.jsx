import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { inr, gain } from '../format.js';

const CLASSES = ['EPF', 'NPS', 'PPF', 'FD', 'Gold', 'Real Estate', 'Other'];

const empty = { name: '', asset_class: 'EPF', account_ref: '', invested_value: '', current_value: '', as_of_date: '', notes: '' };

function AssetForm({ initial, onSave, onCancel }) {
  const [f, setF] = useState(initial || empty);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    if (!f.name || f.current_value === '') return;
    onSave({
      ...f,
      current_value: Number(f.current_value),
      invested_value: f.invested_value === '' ? null : Number(f.invested_value),
    });
  };
  const input = 'border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 w-full';
  return (
    <form onSubmit={submit} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm grid sm:grid-cols-2 gap-3">
      <label className="text-xs text-gray-500">Name
        <input className={input} value={f.name} onChange={set('name')} placeholder="e.g. EPF — Employer 1" />
      </label>
      <label className="text-xs text-gray-500">Asset class
        <select className={input} value={f.asset_class} onChange={set('asset_class')}>
          {CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <label className="text-xs text-gray-500">Current value (₹)
        <input className={input} type="number" step="0.01" value={f.current_value} onChange={set('current_value')} placeholder="e.g. 500000" />
      </label>
      <label className="text-xs text-gray-500">Invested (₹, optional)
        <input className={input} type="number" step="0.01" value={f.invested_value ?? ''} onChange={set('invested_value')} placeholder="leave blank if N/A" />
      </label>
      <label className="text-xs text-gray-500">As-of date
        <input className={input} type="date" value={f.as_of_date || ''} onChange={set('as_of_date')} />
      </label>
      <label className="text-xs text-gray-500">Account ref (optional)
        <input className={input} value={f.account_ref || ''} onChange={set('account_ref')} placeholder="EPF member ID / PRAN" />
      </label>
      <label className="text-xs text-gray-500 sm:col-span-2">Notes
        <input className={input} value={f.notes || ''} onChange={set('notes')} />
      </label>
      <div className="sm:col-span-2 flex gap-2">
        <button type="submit" className="bg-blue-600 text-white text-sm rounded-lg px-4 py-1.5 hover:bg-blue-700">Save</button>
        <button type="button" onClick={onCancel} className="text-sm text-gray-500 hover:underline">Cancel</button>
      </div>
    </form>
  );
}

export default function OtherAssets({ onChanged }) {
  const [assets, setAssets] = useState([]);
  const [editing, setEditing] = useState(null); // asset object or 'new'
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try { setAssets((await api.otherAssets()).assets); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  async function save(data) {
    if (editing && editing.id) await api.updateOtherAsset(editing.id, data);
    else await api.createOtherAsset(data);
    setEditing(null);
    await load();
    onChanged?.();
  }
  async function remove(id) {
    if (!confirm('Delete this asset?')) return;
    await api.deleteOtherAsset(id);
    await load();
    onChanged?.();
  }

  const total = assets.reduce((s, a) => s + (a.current_value || 0), 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="text-sm text-gray-500">
          {assets.length} non-market asset(s) · total <b>{inr(total, { compact: true })}</b>
          <span className="text-gray-400"> · manually maintained (EPF, NPS, PPF, FD, gold…)</span>
        </div>
        {!editing && (
          <button onClick={() => setEditing('new')} className="bg-blue-600 text-white text-sm rounded-lg px-4 py-1.5 hover:bg-blue-700">
            + Add asset
          </button>
        )}
      </div>

      {editing && (
        <AssetForm
          initial={editing === 'new' ? null : { ...editing, invested_value: editing.invested_value ?? '' }}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      )}

      {loading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-gray-500 text-xs uppercase text-left">
                <th className="px-3 py-2">Asset</th><th className="px-3 py-2">Class</th>
                <th className="px-3 py-2 text-right">Invested</th><th className="px-3 py-2 text-right">Current</th>
                <th className="px-3 py-2 text-right">Gain</th><th className="px-3 py-2">As of</th><th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {assets.map((a) => {
                const inv = a.invested_value;
                const pnl = inv != null ? a.current_value - inv : null;
                return (
                  <tr key={a.id} className="border-t border-gray-100 hover:bg-gray-50">
                    <td className="px-3 py-2">
                      <div className="font-medium">{a.name}</div>
                      {a.notes && <div className="text-[11px] text-gray-400 max-w-[360px]">{a.notes}</div>}
                    </td>
                    <td className="px-3 py-2"><span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">{a.asset_class}</span></td>
                    <td className="px-3 py-2 text-right tabular-nums">{inv != null ? inr(inv) : '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{inr(a.current_value)}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${pnl != null ? gain(pnl) : 'text-gray-300'}`}>{pnl != null ? inr(pnl) : '—'}</td>
                    <td className="px-3 py-2 text-gray-500">{a.as_of_date || '—'}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <button onClick={() => setEditing(a)} className="text-xs text-blue-600 hover:underline">Edit</button>
                      <button onClick={() => remove(a.id)} className="text-xs text-red-600 hover:underline ml-2">Delete</button>
                    </td>
                  </tr>
                );
              })}
              {!assets.length && (
                <tr><td colSpan={7} className="px-3 py-8 text-center text-gray-400">No other assets yet. Add your EPF, NPS, PPF, FDs, etc.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
