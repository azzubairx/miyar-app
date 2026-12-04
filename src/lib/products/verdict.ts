import type { EvaluationResult } from '../../types';
import {
  LABELLED_INGREDIENTS,
  LISTED_INGREDIENTS,
  MATCHED_INGREDIENTS,
  PROHIBITED_INGREDIENTS,
  RESTRICTED_INGREDIENTS,
  UNMATCHED_INGREDIENTS,
  arabicQuantity,
} from '../arabic-count';

export type VerdictTone = 'good' | 'attention' | 'danger' | 'unknown';

export interface QuickVerdict {
  tone: VerdictTone;
  title_ar: string;
  message_ar: string;
  points_ar: string[];
}

function foodVerdict(result: Extract<EvaluationResult, { kind: 'food' }>): QuickVerdict {
  const prohibited = result.additives.filter(
    (item) =>
      item.entry?.kind === 'food_additive' &&
      item.entry.regulatory_status.some((status) => status.status === 'prohibited'),
  );
  const points: string[] = [];
  const missing = result.completeness.missing_ar;

  if (prohibited.length > 0) {
    return {
      tone: 'danger',
      title_ar: 'مكوّن محظور في اللائحة',
      message_ar:
        'ظهر في قائمة المكونات مكوّن محظور تنظيميًا. الحظر يعني منع الإضافة في المنتج، لا تشخيصًا لحالتك الصحية.',
      points_ar: prohibited.map((item) => {
        const entry = item.entry;
        const code = entry?.kind === 'food_additive' ? ` (${entry.e_number})` : '';
        return `${entry?.name_ar ?? item.raw}${code}`;
      }),
    };
  }

  if (result.npm.classification === 'less_healthy') {
    points.push(`تصنيف FSA NPM: ${result.npm.score} نقطة`);
    points.push('التصنيف إعلاني، وليس تشخيصًا صحيًا فرديًا.');
    return {
      tone: 'attention',
      title_ar: 'تصنيف FSA: أقل صحة',
      message_ar:
        'المنتج يقع فوق عتبة التصنيف الإعلاني «أقل صحة» وفق نموذج FSA. هذا لا يعني أنه ضار، لكنه لا يناسب الاستهلاك المتكرر بلا موازنة.',
      points_ar: points,
    };
  }

  if (!result.product.ingredientsText.trim()) {
    points.push('لا توجد قائمة مكونات في البيانات المتاحة.');
    if (result.npm.score !== null) points.push(`تصنيف FSA NPM: ${result.npm.score} نقطة`);
    return {
      tone: 'unknown',
      title_ar: 'البيانات غير كافية',
      message_ar:
        'لا توجد قائمة مكونات، لذلك لا يمكن مطابقة الإضافات أو المكونات. القيم الغذائية وحدها لا تكفي لحكم موثوق.',
      points_ar: points,
    };
  }

  if (result.npm.classification === 'not_classified_less_healthy') {
    points.push(`تصنيف FSA NPM: ${result.npm.score} نقطة`);
    points.push('عدم التصنيف لا يعني توازنًا غذائيًا.');
    if (result.unknownIngredients.length > 0) {
      points.push(`${arabicQuantity(result.unknownIngredients.length, UNMATCHED_INGREDIENTS)}.`);
    }
    return {
      tone: 'good',
      title_ar: 'لا إشارات في البيانات المتاحة',
      message_ar:
        'لم يظهر مكوّن محظور، ولم يُصنّف المنتج «أقل صحة» وفق نموذج FSA. هذه ملاحظة على البيانات المطابقة، وليست شهادة سلامة.',
      points_ar: points,
    };
  }

  points.push(`البيانات المكتملة: ${result.completeness.percent}%`);
  if (missing.length > 0) points.push(`ينقص: ${missing.join('، ')}.`);
  return {
    tone: 'unknown',
    title_ar: 'البيانات غير كافية',
    message_ar:
      'لا يمكن إصدار حكم موثوق لأن حقولًا أساسية ناقصة. لم تُفترض أي قيم بديلة، ويمكنك استكمالها يدويًا.',
    points_ar: points,
  };
}

function cosmeticsVerdict(
  result: Extract<EvaluationResult, { kind: 'cosmetics' }>,
): QuickVerdict {
  const { counts } = result;
  const points: string[] = [];

  if (!result.product.ingredientsText.trim() || result.ingredients.length === 0) {
    return {
      tone: 'unknown',
      title_ar: 'البيانات غير كافية',
      message_ar:
        'لا توجد قائمة مكونات قابلة للقراءة لهذا المستحضر. لا نستنتج سلامتها من غياب البيانات.',
      points_ar: ['أضف قائمة INCI يدويًا للحصول على تقييم.'],
    };
  }

  if (counts.prohibited > 0) {
    const names = result.ingredients
      .filter((item) => item.severity === 'regulatory')
      .map((item) => item.entry?.name_ar ?? item.reference?.name ?? item.raw);
    return {
      tone: 'danger',
      title_ar: 'مكوّن محظور في اللائحة',
      message_ar:
        'تضم القائمة مكوّنًا محظورًا في مستحضرات التجميل وفق اللائحة الأوروبية. الحظر تنظيمي، ولا يعني بالضرورة حدوث ضرر لك.',
      points_ar:
        names.length > 0
          ? [...new Set(names)]
          : [`${arabicQuantity(counts.prohibited, PROHIBITED_INGREDIENTS)}.`],
    };
  }

  if (counts.restricted > 0 || counts.labelling > 0) {
    if (counts.restricted > 0) {
      points.push(`${arabicQuantity(counts.restricted, RESTRICTED_INGREDIENTS)}.`);
    }
    if (counts.labelling > 0) {
      points.push(`${arabicQuantity(counts.labelling, LABELLED_INGREDIENTS)}.`);
    }
    points.push('التحقق من الحد غير ممكن دون معرفة التركيز.');
    return {
      tone: 'attention',
      title_ar: 'مكونات تحتاج انتباهًا',
      message_ar:
        'تضم القائمة مكونات مقيدة أو تتطلب وسمًا. القيد لا يعني الحظر، لكنه يستدعي قراءة التحذيرات ومراعاة نوع الاستخدام.',
      points_ar: points,
    };
  }

  if (counts.unknown > 0) {
    points.push(`${arabicQuantity(counts.unknown, UNMATCHED_INGREDIENTS)}.`);
    points.push(`البيانات المكتملة: ${result.completeness.percent}%`);
    return {
      tone: 'unknown',
      title_ar: 'البيانات غير كافية',
      message_ar:
        'بعض المكونات غير مدرجة في قاعدة مِعيار، أو أن القائمة ناقصة. لا يمكن اعتبار ما لم يُطابق آمنًا أو غير آمن.',
      points_ar: points,
    };
  }

  const listed = result.ingredients.filter((item) => item.reference?.status === 'listed').length;
  points.push(`${arabicQuantity(result.ingredients.length, MATCHED_INGREDIENTS)}.`);
  if (listed > 0) {
    points.push(
      `${arabicQuantity(listed, LISTED_INGREDIENTS)}، والتركيز غير معلن فلا يمكن التحقق من الحد الأقصى.`,
    );
  }
  points.push('التركيز غير مذكور، لذلك لا تُحسب حدود التعرض.');
  return {
    tone: 'good',
    title_ar: 'لا إشارات في البيانات المطابقة',
    message_ar:
      'لم يظهر مكوّن محظور أو مقيد أو واجب الوسم في القائمة المطابقة. المكونات المدرجة في الملاحق المسموح بها لا تُعد إشارة، لكنها تخضع لحدود تركيز لم نتحقق منها. هذه ملاحظة على البيانات، وليست شهادة سلامة لكل بشرة.',
    points_ar: points,
  };
}

export function quickVerdict(result: EvaluationResult): QuickVerdict {
  return result.kind === 'food' ? foodVerdict(result) : cosmeticsVerdict(result);
}

export const VERDICT_ICON: Record<VerdictTone, 'check' | 'alert' | 'shield' | 'info'> = {
  good: 'check',
  attention: 'alert',
  danger: 'shield',
  unknown: 'info',
};
