const STYLE_MAP = {
  present: {
    label: 'On Time',
    cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
    dot: 'bg-emerald-500',
  },
  late: {
    label: 'Late',
    cls: 'bg-amber-50 text-amber-700 ring-amber-600/20',
    dot: 'bg-amber-500',
  },
  absent: {
    label: 'Absent',
    cls: 'bg-rose-50 text-rose-700 ring-rose-600/15',
    dot: 'bg-rose-500',
  },
  half_day: {
    label: 'Half Day',
    cls: 'bg-slate-100 text-slate-700 ring-slate-600/15',
    dot: 'bg-slate-500',
  },
  in_field: {
    label: 'Field Work',
    cls: 'bg-blue-50 text-blue-700 ring-blue-600/15',
    dot: 'bg-blue-500',
  },
  in_office: {
    label: 'Work from Office',
    cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
    dot: 'bg-emerald-500',
  },
  completed: {
    label: 'Work Ended',
    cls: 'bg-slate-100 text-slate-700 ring-slate-600/15',
    dot: 'bg-slate-500',
  },
  not_started: {
    label: 'Not Started',
    cls: 'bg-slate-50 text-slate-500 ring-slate-400/20',
    dot: 'bg-slate-400',
  },
  field: {
    label: 'Field Work',
    cls: 'bg-blue-50 text-blue-700 ring-blue-600/15',
    dot: 'bg-blue-500',
  },
  office: {
    label: 'Work from Office',
    cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
    dot: 'bg-emerald-500',
  },
  hybrid: {
    label: 'Hybrid',
    cls: 'bg-slate-100 text-slate-700 ring-slate-500/15',
    dot: 'bg-slate-500',
  },
  active: {
    label: 'Active',
    cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
    dot: 'bg-emerald-500',
  },
  inactive: {
    label: 'Inactive',
    cls: 'bg-slate-100 text-slate-600 ring-slate-500/15',
    dot: 'bg-slate-400',
  },
};

export default function StatusBadge({ value }) {
  const key = String(value || '').toLowerCase();
  const item = STYLE_MAP[key] || {
    label: value || 'Unknown',
    cls: 'bg-slate-100 text-slate-700 ring-slate-500/15',
    dot: 'bg-slate-400',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${item.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${item.dot}`} />
      {item.label}
    </span>
  );
}
