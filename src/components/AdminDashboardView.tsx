import { useState, type FormEvent } from 'react';
import {
  Code2,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Leaf,
  LogOut,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { Button } from './ui/button';
import { useAuthStore } from '../state/authStore';
import { useQuestStore } from '../state/questStore';
import type { CsvImportResponse } from '../auth/authAdapter';
import { escapeCsvExportCell } from '../utils/csvImport';

type AdminTab = 'roster' | 'import' | 'catalog' | 'audit';

function generateTempPassword(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `Reset${hex}A1`;
}

export function AdminDashboardView() {
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const roster = useAuthStore((s) => s.roster);
  const branches = useAuthStore((s) => s.branches);
  const quests = useAuthStore((s) => s.quests);
  const auditLog = useAuthStore((s) => s.auditLog);
  const logout = useAuthStore((s) => s.logout);
  const logoutEverywhere = useAuthStore((s) => s.logoutEverywhere);
  const refreshAdminData = useAuthStore((s) => s.refreshAdminData);
  const refreshAuditLog = useAuthStore((s) => s.refreshAuditLog);
  const registerStudent = useAuthStore((s) => s.registerStudent);
  const importStudentsCsv = useAuthStore((s) => s.importStudentsCsv);
  const resetStudentPassword = useAuthStore((s) => s.resetStudentPassword);
  const setStudentConsent = useAuthStore((s) => s.setStudentConsent);
  const exportStudentData = useAuthStore((s) => s.exportStudentData);
  const deleteStudent = useAuthStore((s) => s.deleteStudent);
  const dispatchAppEvent = useAuthStore((s) => s.dispatchAppEvent);
  const loadQuest = useQuestStore((s) => s.loadQuest);
  const replayLock = useQuestStore((s) => s.replayLock);

  const isSuperAdmin = user?.role === 'super_admin';

  const [tab, setTab] = useState<AdminTab>('roster');
  const [classFilter, setClassFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Add student form state
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [className, setClassName] = useState('8');
  const [section, setSection] = useState('A');
  const [rollNumber, setRollNumber] = useState('');
  const [password, setPassword] = useState('');
  const [consentGranted, setConsentGranted] = useState(true);

  // CSV bulk import state
  const [csvText, setCsvText] = useState(
    'name,class,section,rollNumber\nRiya Sharma,8,A,201\nDev Kulkarni,8,A,202',
  );
  const [csvResult, setCsvResult] = useState<CsvImportResponse | null>(null);
  const [consentOnImport, setConsentOnImport] = useState(false);

  const switchTab = (next: AdminTab) => {
    setTab(next);
    setStatusMessage(null);
    setConfirmDeleteId(null);
  };

  const handleFilter = async () => {
    await refreshAdminData({
      className: classFilter.trim() || undefined,
      section: sectionFilter.trim() || undefined,
    });
  };

  const handleCreateStudent = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    const res = await registerStudent({
      name: name.trim(),
      identifier: identifier.trim(),
      className: className.trim(),
      section: section.trim(),
      rollNumber: rollNumber.trim(),
      password,
      consentGranted,
    });
    if (!res.ok) {
      setStatusMessage(res.error);
      return;
    }
    setName('');
    setIdentifier('');
    setRollNumber('');
    setPassword('');
    setStatusMessage(
      'Student created. Account requires a password change on first sign-in.',
    );
  };

  const handleResetPassword = async (userId: string, studentName: string) => {
    if (busyAction) return;
    setBusyAction(true);
    const tempPass = generateTempPassword();
    const res = await resetStudentPassword(userId, tempPass);
    setBusyAction(false);
    setStatusMessage(
      res.ok
        ? `One-time temporary password for ${studentName}: ${tempPass} (student must change it on next sign-in).`
        : res.error ?? 'Could not reset password.',
    );
  };

  const handleExport = async (userId: string, studentName: string) => {
    try {
      const json = await exportStudentData(userId, 'json');
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${studentName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-data.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage(`Exported data record for ${studentName}.`);
    } catch {
      setStatusMessage('Could not export student record.');
    }
  };

  const handleDeleteConfirmed = async (userId: string, studentName: string) => {
    if (busyAction) return;
    setBusyAction(true);
    const ok = await deleteStudent(userId);
    setBusyAction(false);
    setConfirmDeleteId(null);
    setStatusMessage(
      ok
        ? `Deleted ${studentName} and cascaded progress, awards, uploads, and consent records.`
        : 'Could not delete student record.',
    );
  };

  const handleCsvPreview = async () => {
    if (busyAction) return;
    setBusyAction(true);
    setCsvResult(await importStudentsCsv(csvText, false, consentOnImport));
    setBusyAction(false);
  };

  const handleCsvCommit = async () => {
    if (busyAction) return;
    setBusyAction(true);
    setCsvResult(await importStudentsCsv(csvText, true, consentOnImport));
    setBusyAction(false);
  };

  const handleDownloadCreatedCsv = () => {
    if (!csvResult?.created?.length) return;
    const header = ['name', 'class', 'section', 'rollNumber', 'username', 'temporaryPassword'].join(',');
    const rows = csvResult.created.map((r) =>
      [r.name, r.className, r.section, r.rollNumber, r.username, r.temporaryPassword]
        .map(escapeCsvExportCell)
        .join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'student-temporary-credentials.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-5 sm:p-6">
      <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Shield className="h-6 w-6 text-lavender" aria-hidden="true" />
          <span className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            STARK 2K89
          </span>
          <span className="hidden text-sm text-ivory md:inline whitespace-nowrap shrink-0">
            {school?.name} · {isSuperAdmin ? 'Super Admin' : 'Teacher'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="secondary" size="compact" onClick={() => void logoutEverywhere()}>
            Sign out everywhere
          </Button>
          <Button variant="secondary" size="compact" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign out</span>
          </Button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center py-4 overflow-y-auto">
        <section className="stark-glass-panel pointer-events-auto max-h-[76vh] overflow-y-auto rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-lavender/35 pb-4">
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Admin sections">
              <button
                role="tab"
                type="button"
                aria-selected={tab === 'roster'}
                onClick={() => switchTab('roster')}
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-base font-medium whitespace-nowrap shrink-0 ${
                  tab === 'roster' ? 'border-sand bg-lavender/25 text-white' : 'border-lavender/45 bg-plum text-ivory'
                }`}
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Roster ({roster.length})</span>
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={tab === 'import'}
                onClick={() => switchTab('import')}
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-base font-medium whitespace-nowrap shrink-0 ${
                  tab === 'import' ? 'border-sand bg-lavender/25 text-white' : 'border-lavender/45 bg-plum text-ivory'
                }`}
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                <span>CSV Import</span>
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={tab === 'catalog'}
                onClick={() => switchTab('catalog')}
                className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-base font-medium whitespace-nowrap shrink-0 ${
                  tab === 'catalog' ? 'border-sand bg-lavender/25 text-white' : 'border-lavender/45 bg-plum text-ivory'
                }`}
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                <span>Branches</span>
              </button>
              {isSuperAdmin && (
                <button
                  role="tab"
                  type="button"
                  aria-selected={tab === 'audit'}
                  onClick={() => {
                    switchTab('audit');
                    void refreshAuditLog();
                  }}
                  className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-base font-medium whitespace-nowrap shrink-0 ${
                    tab === 'audit' ? 'border-sand bg-lavender/25 text-white' : 'border-lavender/45 bg-plum text-ivory'
                  }`}
                >
                  <History className="h-4 w-4" aria-hidden="true" />
                  <span>Audit Log</span>
                </button>
              )}
            </div>

            <Button
              variant="primary"
              size="compact"
              onClick={() => {
                if (quests[0]) {
                  loadQuest(quests[0]);
                } else {
                  replayLock();
                }
                dispatchAppEvent({ type: 'ENTER_QUEST' });
              }}
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              <span>Preview quest</span>
            </Button>
          </div>

          {statusMessage && (
            <p role="status" className="mt-4 rounded-xl border border-sand bg-plum p-3 text-base font-medium text-white">
              {statusMessage}
            </p>
          )}

          {tab === 'roster' && (
            <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label htmlFor="filter-class" className="block text-sm text-ivory">Class</label>
                    <input
                      id="filter-class"
                      value={classFilter}
                      onChange={(e) => setClassFilter(e.target.value)}
                      placeholder="All"
                      className="mt-1 min-h-[44px] w-24 rounded-lg border border-lavender/60 bg-plum px-3 text-base text-ivory"
                    />
                  </div>
                  <div>
                    <label htmlFor="filter-section" className="block text-sm text-ivory">Section</label>
                    <input
                      id="filter-section"
                      value={sectionFilter}
                      onChange={(e) => setSectionFilter(e.target.value)}
                      placeholder="All"
                      className="mt-1 min-h-[44px] w-24 rounded-lg border border-lavender/60 bg-plum px-3 text-base text-ivory"
                    />
                  </div>
                  <Button variant="secondary" size="compact" onClick={() => void handleFilter()}>
                    Filter
                  </Button>
                </div>

                <div className="mt-4 overflow-x-auto rounded-xl border border-lavender/40">
                  <table className="w-full text-left text-base">
                    <thead className="border-b border-lavender/35 bg-plum text-sm text-ivory">
                      <tr>
                        <th className="px-3 py-3 font-medium">Student</th>
                        <th className="px-3 py-3 font-medium">Class</th>
                        <th className="px-3 py-3 font-medium">Roll</th>
                        <th className="px-3 py-3 font-medium">Consent</th>
                        <th className="px-3 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-lavender/25 text-ivory">
                      {roster.map(({ profile }) => (
                        <tr key={profile.userId}>
                          <td className="px-3 py-3 font-medium text-white">{profile.name}</td>
                          <td className="px-3 py-3 tabular-nums">
                            {profile.className}-{profile.section}
                          </td>
                          <td className="px-3 py-3 font-mono tabular-nums">{profile.rollNumber}</td>
                          <td className="px-3 py-3 text-sm text-white">
                            {profile.consentStatus}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <div className="flex flex-wrap justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => void handleResetPassword(profile.userId, profile.name)}
                                className="min-h-[44px] cursor-pointer text-sm text-white underline decoration-sand"
                              >
                                Reset PW
                              </button>
                              {isSuperAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void setStudentConsent(
                                        profile.userId,
                                        profile.consentStatus === 'granted' ? 'withdraw' : 'grant',
                                      )
                                    }
                                    className="min-h-[44px] cursor-pointer text-sm text-white underline decoration-lavender"
                                  >
                                    {profile.consentStatus === 'granted' ? 'Withdraw' : 'Grant'}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Export ${profile.name} data`}
                                    onClick={() => void handleExport(profile.userId, profile.name)}
                                    className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg border border-lavender/50 text-ivory hover:border-sand"
                                  >
                                    <Download className="h-4 w-4" aria-hidden="true" />
                                  </button>
                                  {confirmDeleteId === profile.userId ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={busyAction}
                                        onClick={() => void handleDeleteConfirmed(profile.userId, profile.name)}
                                        className="min-h-[44px] cursor-pointer rounded-lg border border-sand bg-sand px-2.5 text-sm font-medium text-plum"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="min-h-[44px] cursor-pointer px-2 text-sm text-ivory underline"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      aria-label={`Delete ${profile.name}`}
                                      onClick={() => setConfirmDeleteId(profile.userId)}
                                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg border border-sand/70 text-ivory hover:bg-sand/20"
                                    >
                                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <form
                onSubmit={handleCreateStudent}
                className="rounded-xl border border-lavender/45 bg-plum/90 p-5 lg:col-span-4"
              >
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                  <UserPlus className="h-5 w-5 text-sand" aria-hidden="true" />
                  <span>Add student</span>
                </h2>
                <div className="mt-4 space-y-3">
                  <input required aria-label="Full name" placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-lavender/60 bg-plum px-3 text-base text-ivory placeholder:text-ivory/60" />
                  <input required aria-label="Username" placeholder="Username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-lavender/60 bg-plum px-3 text-base text-ivory placeholder:text-ivory/60" />
                  <div className="grid grid-cols-3 gap-2">
                    <input required aria-label="Class" placeholder="Class" value={className} onChange={(e) => setClassName(e.target.value)} className="min-h-[44px] rounded-lg border border-lavender/60 bg-plum px-2.5 text-base text-ivory" />
                    <input required aria-label="Section" placeholder="Sec" value={section} onChange={(e) => setSection(e.target.value)} className="min-h-[44px] rounded-lg border border-lavender/60 bg-plum px-2.5 text-base text-ivory" />
                    <input required aria-label="Roll number" placeholder="Roll" value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} className="min-h-[44px] rounded-lg border border-lavender/60 bg-plum px-2.5 text-base text-ivory" />
                  </div>
                  <input required type="password" minLength={8} aria-label="Temporary password" placeholder="Temp password (8+, letter+num)" value={password} onChange={(e) => setPassword(e.target.value)} className="min-h-[44px] w-full rounded-lg border border-lavender/60 bg-plum px-3 text-base text-ivory placeholder:text-ivory/60" />
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-ivory">
                    <input type="checkbox" checked={consentGranted} onChange={(e) => setConsentGranted(e.target.checked)} className="h-4 w-4 accent-sand" />
                    <span>Guardian consent recorded on file</span>
                  </label>
                </div>
                <Button type="submit" variant="primary" className="mt-4 w-full">
                  Create student
                </Button>
              </form>
            </div>
          )}

          {tab === 'import' && (
            <div className="mt-5 space-y-4">
              <p className="text-base text-ivory">
                Columns required: <span className="font-mono text-white">name,class,section,rollNumber</span>. Preview validates and deduplicates before creating accounts.
              </p>
              <textarea
                rows={6}
                aria-label="Student CSV data"
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full rounded-xl border border-lavender/60 bg-plum p-4 font-mono text-sm text-ivory"
              />
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-base text-ivory">
                <input type="checkbox" checked={consentOnImport} onChange={(e) => setConsentOnImport(e.target.checked)} className="h-5 w-5 accent-sand" />
                <span>Mark accounts as guardian consent recorded (off = inactive until granted)</span>
              </label>
              <div className="flex flex-wrap gap-3">
                <Button variant="secondary" onClick={() => void handleCsvPreview()}>
                  Preview import
                </Button>
                <Button variant="primary" onClick={() => void handleCsvCommit()}>
                  Commit import
                </Button>
              </div>
              {csvResult && (
                <div className="rounded-xl border border-lavender/50 bg-plum p-4 text-base text-ivory">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-white">
                      {csvResult.mode === 'preview'
                        ? `Preview: ${csvResult.validRows?.length ?? 0} valid, ${csvResult.errors.length} error(s)`
                        : `Imported: ${csvResult.created?.length ?? 0} created, ${csvResult.errors.length} error(s)`}
                    </p>
                    {csvResult.mode === 'commit' && (csvResult.created?.length ?? 0) > 0 && (
                      <Button variant="secondary" size="compact" onClick={handleDownloadCreatedCsv}>
                        <Download className="h-4 w-4" aria-hidden="true" />
                        <span>Download one-time credentials CSV</span>
                      </Button>
                    )}
                  </div>
                  {csvResult.mode === 'commit' && (csvResult.created?.length ?? 0) > 0 && (
                    <p className="mt-2 text-sm text-ivory">
                      Save or distribute these one-time temporary passwords now; students must change them on first sign-in.
                    </p>
                  )}
                  {csvResult.errors.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white">
                      {csvResult.errors.map((err, i) => (
                        <li key={i}>
                          Row {err.rowNumber}: {err.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === 'catalog' && (
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              {branches.map((branch) => {
                const branchQuests = quests.filter((q) => q.branchId === branch.id);
                return (
                  <article key={branch.id} className="rounded-xl border border-lavender/45 bg-plum/90 p-5">
                    <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-white">
                      {branch.icon === 'leaf' ? (
                        <Leaf className="h-5 w-5 text-sand" aria-hidden="true" />
                      ) : (
                        <Code2 className="h-5 w-5 text-lavender" aria-hidden="true" />
                      )}
                      <span>{branch.name}</span>
                    </h2>
                    <ul className="mt-3 space-y-2 text-base text-ivory">
                      {branchQuests.map((q) => (
                        <li key={q.id} className="flex items-center justify-between gap-3">
                          <span>
                            {q.title}{' '}
                            <span className="font-mono tabular-nums text-sm">v{q.version} · {q.keysRequired} key(s)</span>
                          </span>
                          <Button
                            variant="secondary"
                            size="compact"
                            onClick={() => {
                              loadQuest(q);
                              dispatchAppEvent({ type: 'ENTER_QUEST' });
                            }}
                          >
                            Preview
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          )}

          {tab === 'audit' && isSuperAdmin && (
            <div className="mt-5 overflow-x-auto rounded-xl border border-lavender/40">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-lavender/35 bg-plum text-ivory">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Time</th>
                    <th className="px-3 py-2.5 font-medium">Event</th>
                    <th className="px-3 py-2.5 font-medium">Actor ID</th>
                    <th className="px-3 py-2.5 font-medium">Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-lavender/20 font-mono text-ivory">
                  {auditLog.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-3 py-2 tabular-nums">{entry.createdAt.slice(11, 19)}</td>
                      <td className="px-3 py-2 text-white">{entry.eventType}</td>
                      <td className="px-3 py-2">{entry.actorId ?? 'system'}</td>
                      <td className="px-3 py-2">{entry.actorRole ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <div className="h-14" aria-hidden="true" />
    </div>
  );
}
