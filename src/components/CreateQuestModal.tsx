import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  FileText,
  Image as ImageIcon,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Button } from './ui/button';
import {
  MAX_INPUT_LENGTH,
  MIN_INPUT_LENGTH,
  SAMPLE_PASSAGE,
  detectBranchFromText,
} from '../data/m0Lesson';
import { useAuthStore } from '../state/authStore';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { Branch, Quest } from '../schemas/domain';

type SourceMode = 'text' | 'pdf' | 'image';

const MAX_PDF_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

interface CreateQuestModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onQuestCreated: (quest: Quest, branch: Branch) => void;
  readonly onUseOfflineText?: (rawText: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

export function CreateQuestModal({
  open,
  onClose,
  onQuestCreated,
  onUseOfflineText,
}: CreateQuestModalProps) {
  const branches = useAuthStore((s) => s.branches);
  const uploads = useAuthStore((s) => s.uploads);
  const quests = useAuthStore((s) => s.quests);
  const offlineMode = useAuthStore((s) => s.offlineMode);
  const createQuestFromSource = useAuthStore((s) => s.createQuestFromSource);
  const isOnline = useOnlineStatus();
  const canCallServerAi = isOnline && !offlineMode;

  const [mode, setMode] = useState<SourceMode>('text');
  const [text, setText] = useState('');
  const [titleHint, setTitleHint] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const liveDetectedBranch =
    mode === 'text' && text.trim().length >= MIN_INPUT_LENGTH
      ? detectBranchFromText(text)
      : null;

  useEffect(() => {
    if (!selectedFile || !selectedFile.type.startsWith('image/')) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const switchMode = (nextMode: SourceMode) => {
    if (submitting) return;
    setMode(nextMode);
    setSelectedFile(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const acceptFile = (file: File | null) => {
    setError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (mode === 'pdf') {
      const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        setError('Please choose a PDF file (.pdf).');
        return;
      }
      if (file.size === 0 || file.size > MAX_PDF_BYTES) {
        setError('PDF must be smaller than 8 MB.');
        return;
      }
    } else if (mode === 'image') {
      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        setError('Please choose a PNG, JPEG, or WebP image.');
        return;
      }
      if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
        setError('Image must be smaller than 6 MB.');
        return;
      }
    }
    setSelectedFile(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    acceptFile(e.target.files?.[0] ?? null);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (submitting) return;
    acceptFile(e.dataTransfer.files?.[0] ?? null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'text') {
      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (cleaned.length < MIN_INPUT_LENGTH) {
        setError(`Enter at least ${MIN_INPUT_LENGTH} characters of educational text.`);
        return;
      }
      if (cleaned.length > MAX_INPUT_LENGTH) {
        setError(`Keep passages under ${MAX_INPUT_LENGTH.toLocaleString()} characters.`);
        return;
      }
      if (!canCallServerAi && onUseOfflineText) {
        setText('');
        setTitleHint('');
        onUseOfflineText(cleaned);
        return;
      }
      setSubmitting(true);
      const res = await createQuestFromSource({
        mode: 'text',
        text: cleaned,
        titleHint: titleHint.trim() || undefined,
      });
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setText('');
      setTitleHint('');
      onQuestCreated(res.quest, res.branch);
      return;
    }

    if (!canCallServerAi) {
      setError('PDF and image AI reading require an internet connection and sign-in. Switch to Paste text to build an offline quest immediately.');
      return;
    }

    if (!selectedFile) {
      setError(mode === 'pdf' ? 'Choose a PDF file first.' : 'Choose an image file first.');
      return;
    }

    setSubmitting(true);
    try {
      const base64Data = await readFileAsBase64(selectedFile);
      const mimeType =
        mode === 'pdf' ? 'application/pdf' : selectedFile.type || 'image/png';
      const res = await createQuestFromSource({
        mode,
        fileName: selectedFile.name,
        mimeType,
        base64Data,
        titleHint: titleHint.trim() || undefined,
      });
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSelectedFile(null);
      setTitleHint('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      onQuestCreated(res.quest, res.branch);
    } catch (err) {
      setSubmitting(false);
      setError(err instanceof Error ? err.message : 'Could not read the selected file.');
    }
  };

  const recentUploads = uploads.slice(0, 4);

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-plum/80 p-4 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-quest-heading"
    >
      <div className="stark-glass-panel my-auto w-full max-w-2xl rounded-2xl p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="create-quest-heading"
              className="font-display text-2xl font-semibold text-white"
            >
              Create quest from your notes
            </h2>
            <p className="mt-1 text-base text-ivory">
              Paste a passage, upload a PDF, or drop a photo of your textbook page.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            aria-label="Close create quest panel"
            onClick={onClose}
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-lavender/50 bg-plum text-ivory hover:border-sand hover:text-white disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Source mode tabs */}
        <div
          role="tablist"
          aria-label="Study material source"
          className="mt-5 grid grid-cols-3 gap-2"
        >
          {(
            [
              { id: 'text', label: 'Paste text', icon: BookOpen },
              { id: 'pdf', label: 'Upload PDF', icon: FileText },
              { id: 'image', label: 'Upload image', icon: ImageIcon },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = mode === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={active}
                disabled={submitting}
                onClick={() => switchMode(id)}
                className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium sm:text-base ${
                  active
                    ? 'border-sand bg-lavender/25 text-white'
                    : 'border-lavender/45 bg-plum text-ivory hover:border-ivory/75'
                } disabled:opacity-60`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          {/* Optional title + automatic branch detection status */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="create-quest-title" className="block text-sm font-medium text-white">
                Title (optional)
              </label>
              <input
                id="create-quest-title"
                type="text"
                maxLength={120}
                disabled={submitting}
                value={titleHint}
                onChange={(e) => setTitleHint(e.target.value)}
                placeholder="Auto-detected if left blank"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-lavender/60 bg-plum px-3.5 py-2 text-base text-ivory placeholder:text-ivory/55 focus:border-sand"
              />
            </div>

            <div>
              <span className="block text-sm font-medium text-white">
                Subject branch
              </span>
              <p className="mt-1 flex min-h-[44px] items-center rounded-xl border border-lavender/45 bg-plum/80 px-3.5 py-2 text-sm text-ivory">
                {liveDetectedBranch ? (
                  <span>
                    Detected: <strong className="font-semibold text-white">{liveDetectedBranch.name}</strong>
                  </span>
                ) : (
                  <span>Identified automatically from your content</span>
                )}
              </p>
            </div>
          </div>

          {mode === 'text' ? (
            <div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="create-quest-text" className="block text-sm font-medium text-white">
                  Study passage
                </label>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setText(SAMPLE_PASSAGE);
                    setError(null);
                  }}
                  className="cursor-pointer text-sm font-medium text-ivory underline decoration-sand underline-offset-4 hover:text-white disabled:opacity-50"
                >
                  Load sample
                </button>
              </div>
              <textarea
                id="create-quest-text"
                rows={5}
                maxLength={MAX_INPUT_LENGTH}
                disabled={submitting}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError(null);
                }}
                placeholder="Paste notes, a textbook paragraph, or a science explanation..."
                className="mt-1.5 w-full resize-none rounded-xl border border-lavender/60 bg-plum p-4 text-base leading-relaxed text-ivory placeholder:text-ivory/55 focus:border-sand"
              />
              <p className="mt-1.5 text-right font-mono text-xs tabular-nums text-ivory">
                {text.trim().length} / {MAX_INPUT_LENGTH} chars (min {MIN_INPUT_LENGTH})
              </p>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
                dragActive ? 'border-sand bg-lavender/20' : 'border-lavender/55 bg-plum/80'
              }`}
            >
              <input
                ref={fileInputRef}
                id="create-quest-file"
                type="file"
                accept={
                  mode === 'pdf'
                    ? 'application/pdf,.pdf'
                    : 'image/png,image/jpeg,image/webp'
                }
                disabled={submitting}
                onChange={handleFileChange}
                className="sr-only"
              />

              {selectedFile ? (
                <div className="flex flex-col items-center gap-3">
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Selected study page preview"
                      className="max-h-40 rounded-xl border border-lavender/50 object-contain"
                    />
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-2 text-base text-white">
                    {mode === 'pdf' ? (
                      <FileText className="h-5 w-5 text-sand" aria-hidden="true" />
                    ) : (
                      <ImageIcon className="h-5 w-5 text-sand" aria-hidden="true" />
                    )}
                    <span className="max-w-[260px] truncate font-medium">{selectedFile.name}</span>
                    <span className="font-mono text-sm text-ivory">
                      ({formatBytes(selectedFile.size)})
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-lavender/50 bg-plum px-3 py-1.5 text-sm text-ivory hover:border-sand hover:text-white disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Remove file</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <Upload className="h-8 w-8 text-sand" aria-hidden="true" />
                  <p className="text-base text-ivory">
                    {mode === 'pdf'
                      ? 'Drop a PDF here, or choose a document (max 8 MB).'
                      : 'Drop a PNG, JPEG, or WebP photo here (max 6 MB).'}
                  </p>
                  <label
                    htmlFor="create-quest-file"
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-sand bg-plum px-5 py-2.5 text-base font-medium text-white hover:bg-lavender/25"
                  >
                    <span>{mode === 'pdf' ? 'Choose PDF' : 'Choose image'}</span>
                  </label>
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-sand bg-plum p-3.5 text-sm font-medium text-white"
            >
              <p>{error}</p>
              {mode === 'text' && onUseOfflineText && text.trim().length >= MIN_INPUT_LENGTH && (
                <button
                  type="button"
                  onClick={() => onUseOfflineText(text.replace(/\s+/g, ' ').trim())}
                  className="mt-2 inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 text-sm font-medium text-ivory underline decoration-sand underline-offset-4 hover:text-white"
                >
                  <span>Build this quest offline instead</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <Button
              variant="secondary"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            {mode === 'text' && onUseOfflineText && canCallServerAi && (
              <Button
                type="button"
                variant="secondary"
                disabled={submitting}
                onClick={() => {
                  const cleaned = text.replace(/\s+/g, ' ').trim();
                  if (cleaned.length < MIN_INPUT_LENGTH) {
                    setError(`Enter at least ${MIN_INPUT_LENGTH} characters of educational text.`);
                    return;
                  }
                  if (cleaned.length > MAX_INPUT_LENGTH) {
                    setError(`Keep passages under ${MAX_INPUT_LENGTH.toLocaleString()} characters.`);
                    return;
                  }
                  setError(null);
                  onUseOfflineText(cleaned);
                }}
              >
                Build offline
              </Button>
            )}
            <Button
              type="submit"
              variant="primary"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Forging quest…</span>
                </>
              ) : (
                <>
                  <span>
                    {mode === 'text' && !canCallServerAi
                      ? 'Build offline quest'
                      : 'Create & open quest'}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </Button>
          </div>
        </form>

        {recentUploads.length > 0 && (
          <div className="mt-5 border-t border-lavender/35 pt-4">
            <h3 className="text-sm font-medium text-white">Your recent uploads</h3>
            <ul className="mt-2 space-y-2">
              {recentUploads.map((u) => {
                const linkedQuest = u.questId
                  ? quests.find((q) => q.id === u.questId)
                  : undefined;
                const linkedBranch = u.branchId
                  ? branches.find((b) => b.id === u.branchId)
                  : undefined;
                return (
                  <li
                    key={u.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-lavender/40 bg-plum/85 px-3.5 py-2 text-sm"
                  >
                    <div className="flex min-w-0 items-center gap-2 text-ivory">
                      {u.kind === 'pdf' ? (
                        <FileText className="h-4 w-4 shrink-0 text-sand" aria-hidden="true" />
                      ) : (
                        <ImageIcon className="h-4 w-4 shrink-0 text-sand" aria-hidden="true" />
                      )}
                      <span className="truncate text-white">
                        {u.fileName ?? u.objectPath.split('/').pop()}
                      </span>
                      {linkedBranch && (
                        <span className="shrink-0 text-xs text-sand">
                          {linkedBranch.name}
                        </span>
                      )}
                    </div>
                    {linkedQuest && linkedBranch ? (
                      <button
                        type="button"
                        onClick={() => onQuestCreated(linkedQuest, linkedBranch)}
                        className="shrink-0 cursor-pointer text-sm font-medium text-ivory underline decoration-sand underline-offset-4 hover:text-white"
                      >
                        Open
                      </button>
                    ) : (
                      <span className="shrink-0 text-xs text-ivory/75">{u.status}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
