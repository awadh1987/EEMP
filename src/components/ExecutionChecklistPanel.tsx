import React, { useEffect, useState } from 'react';
import { CheckSquare, Plus, Square, Trash2 } from 'lucide-react';
import type { MarketingPlanContent, ViewLanguageMode } from '../types/marketing';
import type { ChecklistTask } from '../types/growthTools';

interface ExecutionChecklistPanelProps {
  storageKey: string;
  planContent: MarketingPlanContent;
  viewMode: ViewLanguageMode;
}

const getBiText = (val: unknown, lang: 'en' | 'ar'): string => {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object') {
    const rec = val as Record<string, unknown>;
    const pick = rec[lang];
    if (typeof pick === 'string') return pick;
  }
  return '';
};

function buildDefaultChecklist(planContent: MarketingPlanContent): ChecklistTask[] {
  const tasks: ChecklistTask[] = [];
  (planContent.siteAuditFindings ?? []).slice(0, 4).forEach((f, idx) => {
    tasks.push({
      id: `audit-${idx}`,
      phase: 'seo_trust',
      titleEn: `[SEO/Audit] ${getBiText(f?.area, 'en')}: ${getBiText(f?.action, 'en').slice(0, 120)}`,
      titleAr: `[فحص الموقع] ${getBiText(f?.area, 'ar')}: ${getBiText(f?.action, 'ar').slice(0, 120)}`,
      completed: false,
    });
  });

  (planContent.contentCalendar ?? []).slice(0, 4).forEach((w) => {
    const phase =
      w.weekNumber === 1
        ? 'week_1'
        : w.weekNumber === 2
        ? 'week_2'
        : w.weekNumber === 3
        ? 'week_3'
        : 'week_4';
    tasks.push({
      id: `week-${w.weekNumber}`,
      phase,
      titleEn: `Week ${w.weekNumber} (${w.channelFocus}): ${getBiText(w?.theme, 'en')}`,
      titleAr: `الأسبوع ${w.weekNumber}: ${getBiText(w?.theme, 'ar')}`,
      completed: false,
    });
  });

  return tasks;
}

const PHASE_LABELS: Record<ChecklistTask['phase'], string> = {
  seo_trust: 'SEO & Site Readiness',
  week_1: 'Week 1',
  week_2: 'Week 2',
  week_3: 'Week 3',
  week_4: 'Week 4',
  custom: 'Team Task',
};

export const ExecutionChecklistPanel: React.FC<ExecutionChecklistPanelProps> = ({
  storageKey,
  planContent,
  viewMode,
}) => {
  const fullKey = `mada_checklist_v1_${storageKey}`;
  const [tasks, setTasks] = useState<ChecklistTask[]>(() => {
    try {
      const raw = localStorage.getItem(fullKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return buildDefaultChecklist(planContent);
  });

  const [newTaskText, setNewTaskText] = useState('');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(fullKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setTasks(parsed);
          return;
        }
      }
    } catch {
      // ignore
    }
    setTasks(buildDefaultChecklist(planContent));
  }, [fullKey, planContent]);

  const persist = (next: ChecklistTask[]) => {
    setTasks(next);
    try {
      localStorage.setItem(fullKey, JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
  };

  const toggleTask = (id: string) => {
    persist(tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t)));
  };

  const deleteTask = (id: string) => {
    persist(tasks.filter((t) => t.id !== id));
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const text = newTaskText.trim();
    if (!text) return;
    persist([
      ...tasks,
      {
        id: `custom-${Date.now()}`,
        phase: 'custom',
        titleEn: text,
        titleAr: text,
        completed: false,
      },
    ]);
    setNewTaskText('');
  };

  const completedCount = tasks.filter((t) => t.completed).length;
  const pct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Campaign Launch Execution Checklist ·{' '}
            <span className="font-arabic">قائمة تنفيذ الحملة والمتابعة</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Auto-generated from your live site audit priorities and 30-day sprint calendar. Progress saves automatically.
          </p>
        </div>
        <div className="text-right font-mono-tabular shrink-0">
          <div className="text-sm font-semibold text-teal-700 dark:text-teal-300">
            {completedCount} / {tasks.length} completed ({pct}%)
          </div>
        </div>
      </div>

      <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-teal-700 transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Add Custom Task */}
      <form onSubmit={handleAddTask} className="flex gap-2">
        <input
          type="text"
          value={newTaskText}
          onChange={(e) => setNewTaskText(e.target.value)}
          placeholder="Add a launch task (e.g. Set up WhatsApp Business catalog, launch Sana'a Meta ad set)..."
          className="flex-1 px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 rounded-lg whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Task</span>
        </button>
      </form>

      {/* Task List */}
      <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
        {tasks.map((task) => (
          <div
            key={task.id}
            className="p-4 flex items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <button
              type="button"
              onClick={() => toggleTask(task.id)}
              className="flex items-start gap-3 text-left flex-1 min-w-0"
            >
              {task.completed ? (
                <CheckSquare className="w-4 h-4 text-teal-700 dark:text-teal-300 shrink-0 mt-0.5" />
              ) : (
                <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 space-y-1 flex-1">
                <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                  {PHASE_LABELS[task.phase]}
                </div>
                {viewMode !== 'ar' && (
                  <div
                    className={`text-sm ${
                      task.completed ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {task.titleEn}
                  </div>
                )}
                {viewMode !== 'en' && task.titleAr !== task.titleEn && (
                  <div
                    dir="rtl"
                    className={`font-arabic text-xs ${
                      task.completed ? 'line-through text-slate-400 dark:text-slate-500' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {task.titleAr}
                  </div>
                )}
              </div>
            </button>
            <button
              type="button"
              onClick={() => deleteTask(task.id)}
              aria-label="Remove task"
              className="p-1.5 text-slate-400 hover:text-red-600 rounded"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
