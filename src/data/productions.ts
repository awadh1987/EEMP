import type { CampaignGoal, ProductionProfile } from '../types/marketing';

export const DEFAULT_PRODUCTIONS: ProductionProfile[] = [
  {
    slug: 'eemp',
    nameEn: 'EEMP Direct Marketing Agency',
    nameAr: 'وكالة EEMP للتسويق المتكامل',
    url: 'https://eemp.marketing-ye.online/',
    customDomain: '',
    subdomain: 'eemp.marketing-ye.online',
    dbName: 'eemp_tenant_eemp',
    dbStatus: 'isolated_db',
    isPlatformTenant: true,
    sectorEn: 'Full-Service AI Marketing & Growth Agency',
    sectorAr: 'وكالة تسويق متكامل ونمو رقمي بالذكاء الاصطناعي',
    summaryEn:
      'EEMP operating as its own dedicated flagship marketing agency — serving direct marketing clients with bilingual strategy, brand identity, AI graphics & video, paid ads, and an isolated client portal.',
    summaryAr:
      'تعمل منصة EEMP كوكالة تسويق مستقلة لخدمة عملائها المباشرين بالخطط التسويقية والهوية البصرية وتصميم الجرافيك والفيديو والإعلانات وبوابة العملاء المعزولة.',
    defaultBudgetUsd: 2000,
    targetMarkets: ["Sana'a & Aden", 'Riyadh & Jeddah', 'Dubai & Abu Dhabi', 'MENA B2B & Retail'],
  },
];

export const CAMPAIGN_GOALS: {
  value: CampaignGoal;
  labelEn: string;
  labelAr: string;
  descEn: string;
  descAr: string;
}[] = [
  {
    value: 'lead_gen',
    labelEn: 'B2B Lead Generation & Demos',
    labelAr: 'توليد عملاء محتملين وحجوزات تجريبية',
    descEn: 'Drive qualified WhatsApp inquiries, demo requests, and field-sales appointments.',
    descAr: 'جذب استفسارات واتساب مؤهلة وطلبات عروض تجريبية ومواعيد مبيعات ميدانية.',
  },
  {
    value: 'launch',
    labelEn: 'Market Launch & Awareness',
    labelAr: 'إطلاق السوق وبناء الوعي',
    descEn: 'Introduce the live platform across target cities with high-velocity discovery campaigns.',
    descAr: 'التعريف بالمنصة في المدن المستهدفة عبر حملات انتشار سريعة.',
  },
  {
    value: 'brand_trust',
    labelEn: 'SEO, Indexing & Domain Trust',
    labelAr: 'الظهور في محركات البحث وبناء الثقة',
    descEn: 'Strengthen search indexing, social proof, case studies, and institutional credibility.',
    descAr: 'تعزيز الأرشفة في جوجل، قصص النجاح، وبناء الثقة المؤسسية للنطاقات الجديدة.',
  },
  {
    value: 'gcc_expansion',
    labelEn: 'GCC & Cross-Border Expansion',
    labelAr: 'التوسع الخليجي والعابر للحدود',
    descEn: 'Position for Saudi, Omani, and regional enterprise buyers and diaspora decision-makers.',
    descAr: 'استهداف الشركات في السعودية وعُمان والمغتربين وأصحاب القرار الإقليميين.',
  },
  {
    value: 'retention',
    labelEn: 'Merchant Activation & Referrals',
    labelAr: 'تفعيل العملاء وبرامج الإحالة',
    descEn: 'Convert trial accounts into paid subscriptions and mobilize partner referrals.',
    descAr: 'تحويل الحسابات التجريبية إلى اشتراكات مدفوعة وتفعيل التسويق بالإحالة.',
  },
];
