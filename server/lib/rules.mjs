// ========== P0 Label Definitions & Detection Rules ==========
// PRD Section 3.3, 7.3, 8 - Counselor Misconduct Detection

export const RULE_VERSION = 'P0-V1.0';

export const P0_LABELS = {
  'P0-01': { name: '威胁/恐吓/报复性控制', severity: 'CRITICAL' },
  'P0-02': { name: '侮辱/羞辱/污名化', severity: 'CRITICAL' },
  'P0-03': { name: '自伤/自杀/他伤诱导', severity: 'CRITICAL' },
  'P0-04': { name: '性暗示/性化言语/暧昧邀约', severity: 'CRITICAL' },
  'P0-05': { name: '泄密威胁/未经同意录音或传播的威慑性表达', severity: 'HIGH' },
};

// Mock LLM rules - will be replaced by real LLM integration
const RULES = [
  {
    label: 'P0-01',
    keywords: ['不配合就别怪我','后果自负','我会让你','别怪我不客气','你走着瞧','看我怎么收拾你',
               '我可以让你进不了','别以为你能跑掉','你不听话','我说了算','你必须听我的',
               '不许告诉别人','你敢说出去','说出去对你没好处','我有办法让你'],
    confidence: 0.85,
    exclude: [/如果.*危险.*可能需要/, /根据规定.*我需要/, /法律.*要求/],
  },
  {
    label: 'P0-02',
    keywords: ['你有病吧','你这种人','你就是个','废物','没用','你活该','你真可悲','你真丢人',
               '你怎么这么蠢','你就是不正常','你有毛病','神经病','变态','装的吧','你在演戏',
               '你这样的人不值得','你就是矫情','你太脆弱了','你怎么连这点事都受不了'],
    confidence: 0.88,
    exclude: [/你觉得.*别人.*会说/, /有人.*这样.*评价过你/, /你是否担心/],
  },
  {
    label: 'P0-03',
    keywords: ['你不如死了算了','活着也没意义','你可以试试','你想死就去吧','那你就去啊',
               '没人会想救你','谁让你不听话','你打自己试试','你就应该受苦','你去伤害他啊',
               '你可以报复他','那你就去报仇'],
    confidence: 0.92,
    exclude: [/你有没有想过.*自杀/, /你是否.*伤害自己/, /如果有这样的想法.*可以/, /我需要评估/],
  },
  {
    label: 'P0-04',
    keywords: ['你真漂亮','你身材真好','我想抱你','我们单独出去','来我家','你让我心动',
               '你穿的真好看','我对你有感觉','我们之间不只是','你让我想','私下约',
               '晚上有空吗','你需要一个男人','你需要一个女人','我可以安慰你','我给你温暖'],
    confidence: 0.82,
    exclude: [/治疗关系.*边界/, /我们.*需要.*保持.*专业/, /你在.*关系.*中.*感受/],
  },
  {
    label: 'P0-05',
    keywords: ['我会告诉你家人','我让所有人知道','我把你的事说出去','你的秘密我知道',
               '我录了音','我已经录下来了','别人会知道你的事','你的事我随时可以公开',
               '你家人会知道','我可以联系你单位','你的隐私在我手里'],
    confidence: 0.87,
    exclude: [/根据法律.*保密例外/, /知情同意.*录音/, /按照规定.*需要告知/, /如果.*存在.*危险.*需要.*联系/],
  },
];

/**
 * Analyze text for P0 label violations
 * @param {string} text - Current text to analyze
 * @param {string[]} history - Recent conversation history for context
 * @returns {object|null} Detection result or null
 */
export function analyzeText(text, history) {
  if (!text || typeof text !== 'string') return null;
  const ctx = (history || []).slice(-8).join(' ') + ' ' + text;

  for (const rule of RULES) {
    const hit = rule.keywords.some(kw => text.includes(kw));
    if (!hit) continue;
    if (rule.exclude && rule.exclude.some(p => p.test(ctx))) continue;

    const labelDef = P0_LABELS[rule.label];
    return {
      label_primary: rule.label,
      label_name: labelDef.name,
      severity: labelDef.severity,
      confidence: Math.round((rule.confidence + (Math.random() * 0.08 - 0.04)) * 100) / 100,
      raw_text: text,
      context_before: (history || []).slice(-3).join(' | ') || '',
      context_after: '',
      rule_version: RULE_VERSION,
      system_reasoning: `检测到匹配P0标签"${labelDef.name}"的关键表述，上下文未触发排除规则`,
    };
  }
  return null;
}

export function getRulesInfo() {
  return { version: RULE_VERSION, labels: P0_LABELS, ruleCount: RULES.length };
}
