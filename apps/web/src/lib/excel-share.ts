import * as XLSX from 'xlsx';

export interface TemplatePlayerRow {
  'Player Name': string;
  Age: number;
  Nationality: string;
  'Batting Style': string;
  'Bowling Style': string;
  Role: string;
  Origin: string;
  Category: string;
  'Base Price': string | number;
  'Previous Teams': string;
}

export const PLAYERS_TEMPLATE_COLUMNS: {
  key: keyof TemplatePlayerRow;
  hint: string;
  required?: boolean;
}[] = [
  { key: 'Player Name', hint: 'Full player name (required)', required: true },
  { key: 'Age', hint: 'Numeric age (10-75)' },
  { key: 'Nationality', hint: 'Country e.g. India, Australia' },
  { key: 'Batting Style', hint: 'right | left' },
  { key: 'Bowling Style', hint: 'fast | fast_medium | medium | off_break | leg_break' },
  { key: 'Role', hint: 'batsman | bowler | all_rounder | wicketkeeper' },
  { key: 'Origin', hint: 'domestic | overseas' },
  { key: 'Category', hint: 'Marquee | Category A | Category B | Uncapped | custom' },
  { key: 'Base Price', hint: 'Supports 2 Cr, 50 L, or raw number (e.g. 2000000)' },
  { key: 'Previous Teams', hint: 'Comma-separated e.g. RCB, MI' },
];

export const PLAYERS_TEMPLATE_ROWS: TemplatePlayerRow[] = [
  {
    'Player Name': 'Virat Sharma',
    Age: 26,
    Nationality: 'India',
    'Batting Style': 'right',
    'Bowling Style': 'medium',
    Role: 'batsman',
    Origin: 'domestic',
    Category: 'Marquee',
    'Base Price': '2 Cr',
    'Previous Teams': 'RCB, Delhi',
  },
  {
    'Player Name': 'Liam Carter',
    Age: 28,
    Nationality: 'Australia',
    'Batting Style': 'left',
    'Bowling Style': 'fast',
    Role: 'all_rounder',
    Origin: 'overseas',
    Category: 'Category A',
    'Base Price': '50 L',
    'Previous Teams': 'MI',
  },
  {
    'Player Name': 'Rohan Kulkarni',
    Age: 22,
    Nationality: 'India',
    'Batting Style': 'right',
    'Bowling Style': 'leg_break',
    Role: 'wicketkeeper',
    Origin: 'domestic',
    Category: 'Uncapped',
    'Base Price': 1000000,
    'Previous Teams': '',
  },
];

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function buildPlayersTemplateWorkbook(): XLSX.WorkBook {
  const ws = XLSX.utils.json_to_sheet(PLAYERS_TEMPLATE_ROWS);
  ws['!cols'] = [
    { wch: 20 },
    { wch: 6 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
    { wch: 15 },
    { wch: 12 },
    { wch: 14 },
    { wch: 13 },
    { wch: 18 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Players');
  return wb;
}

export function workbookToXlsxBlob(wb: XLSX.WorkBook): Blob {
  const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([data], { type: XLSX_MIME });
}

/**
 * Safe Blob download that attaches a hidden anchor with explicit download attribute
 * and never triggers a tab redirect / blob URL navigation.
 */
export function downloadBlobSafely(blob: Blob, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Uses native Web Share API with file attachment when supported (mobile WhatsApp,
 * Excel, Sheets, Files) and falls back cleanly to safe local download.
 */
export async function shareOrDownloadWorkbook(params: {
  workbook: XLSX.WorkBook;
  filename: string;
  title: string;
  text: string;
}): Promise<{ method: 'shared' | 'downloaded' | 'cancelled'; message: string }> {
  const blob = workbookToXlsxBlob(params.workbook);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    const file = new File([blob], params.filename, { type: XLSX_MIME });
    const canShareFile =
      typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
    if (canShareFile) {
      try {
        await navigator.share({
          files: [file],
          title: params.title,
          text: params.text,
        });
        return { method: 'shared', message: `Shared ${params.filename}!` };
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { method: 'cancelled', message: 'Share dismissed.' };
        }
        // Fallback to download on unsupported browsers
      }
    }
  }

  downloadBlobSafely(blob, params.filename);
  return { method: 'downloaded', message: `Downloaded ${params.filename}.` };
}

export function downloadPlayersCsvSafely(): void {
  const ws = XLSX.utils.json_to_sheet(PLAYERS_TEMPLATE_ROWS);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  downloadBlobSafely(blob, 'cricket-auction-players-template.csv');
}

export function buildPlayersTsvText(): string {
  const headers = PLAYERS_TEMPLATE_COLUMNS.map((c) => c.key);
  const lines = [
    headers.join('\t'),
    ...PLAYERS_TEMPLATE_ROWS.map((row) => headers.map((h) => String(row[h] ?? '')).join('\t')),
  ];
  return lines.join('\n');
}
