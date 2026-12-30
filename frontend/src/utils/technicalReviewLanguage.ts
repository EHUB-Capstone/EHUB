import i18n from '../i18n/index.ts';

export type ReviewText = { key: string; label: string; description: string; evidence: string; isLiteral?: boolean; labelEn?: string | null; labelVi?: string | null; descriptionEn?: string | null; descriptionVi?: string | null; evidenceEn?: string | null; evidenceVi?: string | null };
const translationKeys: Record<string, { label: string; description: string; evidence: string }> = {
  mainFunction: { label: 'chucNangChinh', description: 'luongSuDungCotLoiChay', evidence: 'evidence.mainFunction' },
  interface: { label: 'giaoDienVaTraiNghiem', description: 'deHieuDeThaoTacHien', evidence: 'evidence.interface' },
  technology: { label: 'congNgheVaCauTruc', description: 'congNghePhuHopNhomGiai', evidence: 'evidence.technology' },
  security: { label: 'duLieuVaBaoMatCo', description: 'kiemTraDuLieuNhapPhan', evidence: 'evidence.security' },
  testing: { label: 'kiemThuVaCaiTien', description: 'coKiemThuChucNangChinh', evidence: 'evidence.testing' },
};

export function updateTechnicalReviewField<T extends ReviewText>(item: T, field: 'label' | 'description' | 'evidence', language: string, value: string): T {
  void language;
  return { ...item, [field]: value, isLiteral: true };
}

// Only translate text that still exactly matches a known default. Custom edits are never replaced.
export function localizeTechnicalReview<T extends ReviewText>(item: T, language: string): T {
  if (item.isLiteral) return { ...item };
  const keys = translationKeys[item.key];
  const english = i18n.getFixedT('en', 'checkpoint');
  const vietnamese = i18n.getFixedT('vi', 'checkpoint');
  const target = language.toLowerCase().startsWith('vi') ? vietnamese : english;
  const result = { ...item };
  for (const field of ['label', 'description', 'evidence'] as const) {
    const fieldKey = `${field}${language.toLowerCase().startsWith('vi') ? 'Vi' : 'En'}` as keyof ReviewText;
    const localized = item[fieldKey];
    if (typeof localized === 'string') result[field] = localized;
    else if (keys) {
      const key = `feedbackThread.${keys[field]}`;
      if (item[field] === english(key) || item[field] === vietnamese(key)) result[field] = target(key);
    }
  }
  return result;
}
