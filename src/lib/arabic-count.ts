/**
 * Arabic counts change shape with the number: one, two, three to ten, and
 * eleven and above each take a different noun form. Writing `1 مكوّنًا` is a
 * common machine-translation error, so every count in the interface goes
 * through this helper.
 */
export interface CountForms {
  /** Exactly one: «مكوّن واحد». */
  one: string;
  /** Exactly two: «مكوّنان». */
  two: string;
  /** Three to ten: the plural noun, «مكوّنات». */
  few: string;
  /** Eleven and above: the singular accusative, «مكوّنًا». */
  many: string;
}

export function arabicQuantity(count: number, forms: CountForms): string {
  if (count === 1) return forms.one;
  if (count === 2) return forms.two;
  if (count >= 3 && count <= 10) return `${count} ${forms.few}`;
  return `${count} ${forms.many}`;
}

export const UNMATCHED_INGREDIENTS: CountForms = {
  one: 'مكوّن واحد لم يُطابق قاعدة المعرفة',
  two: 'مكوّنان لم يُطابقا قاعدة المعرفة',
  few: 'مكوّنات لم تُطابق قاعدة المعرفة',
  many: 'مكوّنًا لم يُطابق قاعدة المعرفة',
};

export const IDENTIFIED_ADDITIVES: CountForms = {
  one: 'إضافة واحدة معروفة',
  two: 'إضافتان معروفتان',
  few: 'إضافات معروفة',
  many: 'إضافة معروفة',
};

export const MATCHED_INGREDIENTS: CountForms = {
  one: 'مكوّن واحد طابق قاعدة المعرفة',
  two: 'مكوّنان طابقا قاعدة المعرفة',
  few: 'مكوّنات طابقت قاعدة المعرفة',
  many: 'مكوّنًا طابق قاعدة المعرفة',
};

export const PROHIBITED_INGREDIENTS: CountForms = {
  one: 'مكوّن واحد محظور',
  two: 'مكوّنان محظوران',
  few: 'مكوّنات محظورة',
  many: 'مكوّنًا محظورًا',
};

export const RESTRICTED_INGREDIENTS: CountForms = {
  one: 'مكوّن واحد مقيّد بشرط أو حد',
  two: 'مكوّنان مقيّدان بشرط أو حد',
  few: 'مكوّنات مقيدة بشرط أو حد',
  many: 'مكوّنًا مقيّدًا بشرط أو حد',
};

export const LISTED_INGREDIENTS: CountForms = {
  one: 'مكوّن واحد مدرج في ملحق مسموح به',
  two: 'مكوّنان مدرجان في ملحق مسموح به',
  few: 'مكونات مدرجة في ملاحق مسموح بها',
  many: 'مكوّنًا مدرجًا في ملحق مسموح به',
};

export const LABELLED_INGREDIENTS: CountForms = {
  one: 'مكوّن واحد يتطلب وسمًا أو تحذيرًا',
  two: 'مكوّنان يتطلبان وسمًا أو تحذيرًا',
  few: 'مكوّنات تتطلب وسمًا أو تحذيرًا',
  many: 'مكوّنًا يتطلب وسمًا أو تحذيرًا',
};
