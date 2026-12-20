import { uniqueRollNumberKey } from '../schemas/domain.ts';

/**
 * CSV Bulk Student Import parser & validator.
 * Handles header validation, batch deduplication, existing roll-number conflicts,
 * row-by-row error reporting, and CSV formula-injection neutralization.
 */

export interface CsvImportRowInput {
  readonly rowNumber: number;
  readonly name: string;
  readonly className: string;
  readonly section: string;
  readonly rollNumber: string;
  readonly username: string;
}

export interface CsvImportPreview {
  readonly validRows: ReadonlyArray<CsvImportRowInput>;
  readonly errors: ReadonlyArray<{ readonly rowNumber: number; readonly error: string }>;
  readonly totalRows: number;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function sanitizeCell(value: string): string {
  const trimmed = value.trim();
  // Block spreadsheet formula injection vectors
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return trimmed.replace(/^[=+\-@\t\r]+/, '');
  }
  return trimmed;
}

export function deriveUsername(
  name: string,
  className: string,
  section: string,
  rollNumber: string,
): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 28);
  const suffix = `${className}${section}${rollNumber}`
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return `${base || 'student'}.${suffix}`.slice(0, 64);
}

export function parseAndValidateStudentCsv(
  csvText: string,
  existingRollKeys: ReadonlySet<string>,
  existingUsernames: ReadonlySet<string>,
  maxRows = 200,
): CsvImportPreview {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      validRows: [],
      errors: [{ rowNumber: 1, error: 'Include a header row and at least one student row.' }],
      totalRows: 0,
    };
  }

  const headerCols = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const idxName = headerCols.findIndex((h) => h === 'name' || h === 'fullname');
  const idxClass = headerCols.findIndex((h) => h === 'class' || h === 'classname' || h === 'grade');
  const idxSection = headerCols.findIndex((h) => h === 'section' || h === 'sec');
  const idxRoll = headerCols.findIndex((h) => h === 'rollnumber' || h === 'roll' || h === 'rollno');
  const idxUsername = headerCols.findIndex((h) => h === 'username' || h === 'identifier' || h === 'userid');

  if (idxName === -1 || idxClass === -1 || idxSection === -1 || idxRoll === -1) {
    return {
      validRows: [],
      errors: [
        {
          rowNumber: 1,
          error: 'CSV header must include columns: name, class, section, roll number.',
        },
      ],
      totalRows: Math.max(0, lines.length - 1),
    };
  }

  const dataLines = lines.slice(1, maxRows + 1);
  const validRows: CsvImportRowInput[] = [];
  const errors: Array<{ rowNumber: number; error: string }> = [];
  const seenRollKeys = new Set<string>(existingRollKeys);
  const seenUsernames = new Set<string>(existingUsernames);

  for (let i = 0; i < dataLines.length; i += 1) {
    const rowNumber = i + 2;
    const cols = splitCsvLine(dataLines[i]);
    const name = sanitizeCell(cols[idxName] ?? '');
    const className = sanitizeCell(cols[idxClass] ?? '');
    const section = sanitizeCell(cols[idxSection] ?? '').toUpperCase();
    const rollNumber = sanitizeCell(cols[idxRoll] ?? '');

    if (name.length < 2 || name.length > 120) {
      errors.push({ rowNumber, error: 'Name must be between 2 and 120 characters.' });
      continue;
    }
    if (!className || className.length > 32) {
      errors.push({ rowNumber, error: 'Class is required.' });
      continue;
    }
    if (!section || section.length > 16) {
      errors.push({ rowNumber, error: 'Section is required.' });
      continue;
    }
    if (!rollNumber || rollNumber.length > 32) {
      errors.push({ rowNumber, error: 'Roll number is required.' });
      continue;
    }

    const rKey = uniqueRollNumberKey(className, section, rollNumber);
    if (seenRollKeys.has(rKey)) {
      errors.push({
        rowNumber,
        error: `Duplicate roll number ${rollNumber} in Class ${className} Section ${section}.`,
      });
      continue;
    }

    let username: string;
    const rawUsername = idxUsername !== -1 ? sanitizeCell(cols[idxUsername] ?? '').toLowerCase() : '';
    if (rawUsername) {
      if (!/^[a-z0-9._-]{3,64}$/.test(rawUsername)) {
        errors.push({
          rowNumber,
          error: 'Username must be 3–64 characters using letters, numbers, dots, hyphens, or underscores.',
        });
        continue;
      }
      if (seenUsernames.has(rawUsername)) {
        errors.push({
          rowNumber,
          error: `Username "${rawUsername}" is already in use.`,
        });
        continue;
      }
      username = rawUsername;
    } else {
      username = deriveUsername(name, className, section, rollNumber);
      let bump = 1;
      while (seenUsernames.has(username)) {
        username = `${deriveUsername(name, className, section, rollNumber).slice(0, 56)}.${bump}`;
        bump += 1;
      }
    }

    seenRollKeys.add(rKey);
    seenUsernames.add(username);
    validRows.push({ rowNumber, name, className, section, rollNumber, username });
  }

  if (lines.length - 1 > maxRows) {
    errors.push({
      rowNumber: maxRows + 2,
      error: `Import capped at ${maxRows} rows per batch.`,
    });
  }

  return {
    validRows,
    errors,
    totalRows: lines.length - 1,
  };
}

/**
 * Safely escape CSV cells on export to neutralize formula injection.
 */
export function escapeCsvExportCell(raw: string | number | boolean | undefined): string {
  const str = String(raw ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
