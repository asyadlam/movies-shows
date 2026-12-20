"use client";

import { useRef, useState, type ChangeEvent } from "react";
import type { Title } from "@/lib/types";
import {
  MAX_IMPORT_BYTES,
  parseImportText,
  planImport,
  summaryText,
  type ImportEntry,
  type ImportPlan,
  type ImportSummary,
} from "@/lib/import";
import { Sheet } from "./Sheet";
import { ghostButtonClass, Notice, primaryButtonClass } from "./form-bits";

interface ImportModalProps {
  titles: Title[];
  onImport: (
    entries: ImportEntry[],
    onProgress: (done: number, total: number) => void,
  ) => Promise<{ imported: number; duplicates: number; failed: number }>;
  onClose: () => void;
}

type Step =
  | { kind: "choose" }
  | { kind: "preview"; fileName: string; plan: ImportPlan }
  | { kind: "importing"; done: number; total: number }
  | { kind: "done"; summary: ImportSummary };

/** "Import JSON": pick a file, see what will happen, import, get "Imported N, skipped M". */
export function ImportModal({ titles, onImport, onClose }: ImportModalProps) {
  const [step, setStep] = useState<Step>({ kind: "choose" });
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
    if (!file) return;
    setError(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setError("That file is too large (limit 2 MB).");
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setError("Couldn't read that file.");
      return;
    }
    const parsed = parseImportText(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setStep({ kind: "preview", fileName: file.name, plan: planImport(parsed.items, titles) });
  };

  const run = async (plan: ImportPlan) => {
    setStep({ kind: "importing", done: 0, total: plan.entries.length });
    const outcome = await onImport(plan.entries, (done, total) => setStep({ kind: "importing", done, total }));
    const duplicates = plan.duplicates + outcome.duplicates;
    const invalid = plan.invalid.length;
    setStep({
      kind: "done",
      summary: {
        imported: outcome.imported,
        invalid,
        duplicates,
        skipped: invalid + duplicates,
        failed: outcome.failed,
      },
    });
  };

  return (
    <Sheet labelledBy="import-heading" onClose={onClose} widthClass="sm:max-w-xl">
      <div className="flex flex-col gap-4 p-5 pt-3 sm:p-7">
        <div className="pr-10">
          <h2 id="import-heading" className="text-2xl font-semibold text-ink">
            Import JSON
          </h2>
          <p className="mt-1 text-sm text-mauve">
            Add titles from a JSON file (a list of title objects — see the README for the format). Duplicates
            are skipped.
          </p>
        </div>

        {step.kind === "choose" && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="application/json,.json"
              onChange={onFile}
              className="sr-only"
              aria-label="Choose a JSON file"
              data-testid="import-file"
            />
            <button type="button" onClick={() => inputRef.current?.click()} className={`${primaryButtonClass} self-start`}>
              Choose a .json file
            </button>
          </>
        )}

        {error && <Notice>{error}</Notice>}

        {step.kind === "preview" && (
          <>
            <p className="text-sm text-ink">
              <span className="font-medium">{step.fileName}</span>: {step.plan.entries.length} to import
              {step.plan.duplicates > 0 && `, ${step.plan.duplicates} already in your library`}
              {step.plan.invalid.length > 0 && `, ${step.plan.invalid.length} invalid`}.
            </p>
            {step.plan.invalid.length > 0 && (
              <ul className="max-h-32 list-disc overflow-y-auto rounded-2xl bg-plum/60 py-2 pl-8 pr-3 text-xs text-mauve">
                {step.plan.invalid.slice(0, 8).map((i) => (
                  <li key={i.position}>
                    Entry {i.position}: {i.reason}
                  </li>
                ))}
                {step.plan.invalid.length > 8 && <li>…and {step.plan.invalid.length - 8} more.</li>}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={step.plan.entries.length === 0}
                onClick={() => void run(step.plan)}
                className={primaryButtonClass}
              >
                {step.plan.entries.length === 0
                  ? "Nothing to import"
                  : `Import ${step.plan.entries.length} title${step.plan.entries.length === 1 ? "" : "s"}`}
              </button>
              <button type="button" onClick={() => setStep({ kind: "choose" })} className={ghostButtonClass}>
                Choose another file
              </button>
            </div>
          </>
        )}

        {step.kind === "importing" && (
          <p role="status" className="text-sm text-ink">
            Importing… {step.done} of {step.total}
          </p>
        )}

        {step.kind === "done" && (
          <>
            <Notice tone={step.summary.failed ? "error" : "info"}>{summaryText(step.summary)}</Notice>
            <button type="button" onClick={onClose} className={`${primaryButtonClass} self-start`}>
              Done
            </button>
          </>
        )}
      </div>
    </Sheet>
  );
}
