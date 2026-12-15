import type { CampaignGoal, ProductionProfile } from '../types/marketing';

export const DEFAULT_PRODUCTIONS: ProductionProfile[] = [
  {
    slug: 'oxengl',
    nameEn: 'OxenGL Sovereign Cloud & ERP',
    nameAr: 'أوكسن جي إل — السحابة السيادية ونظام ERP',
    url: 'https://oxengl.me/',
    sectorEn: 'Industrial ERP & Sovereign Cloud',
    sectorAr: 'أنظمة ERP الصناعية والسحابة السيادية',
    summaryEn:
      'Enterprise multi-tenant sovereign cloud and ERP platform engineered for heavy industries, quarry operations, heavy contracting, weighbridge control, fleet haulage, double-entry general ledger (IFRS/GAAP/SOCPA), and ZATCA Phase 2 e-invoicing compliance.',
    summaryAr:
      'منصة سحابية سيادية ونظام ERP مؤسسي متعدد المنشآت مصممة للصناعات الثقيلة، المحاجر والكسارات، المقاولات الكبرى، إدارة الموازين والأساطيل والنقل الثقيل، الحسابات العامة، والربط مع الفوترة الإلكترونية ZATCA المرحلة الثانية.',
    defaultBudgetUsd: 3500,
    targetMarkets: ['Sana\'a & Aden', 'Riyadh & Jeddah', 'Dammam & Eastern Province', 'Oman & GCC Contractors'],
  },
  {
    slug: 'qat-world',
    nameEn: 'Qat World (UAS Agri Platform)',
    nameAr: 'منصة التسويق الزراعي الموحدة (Qat World)',
    url: 'https://qat.world/',
    sectorEn: 'Agri-Commerce ERP & Supply Chain',
    sectorAr: 'التسويق الزراعي والمحاسبة وسلاسل الإمداد',
    summaryEn:
      'Unified agricultural marketing, accounting, and agency management platform in Yemen providing double-entry accounting, inventory, supply chain tracking, and dedicated client portals for agricultural agencies and distributors.',
    summaryAr:
      'منصة موحدة لتسويق وإدارة منتجات القطاعات الزراعية في اليمن، توفر نظام محاسبة قيد مزدوج، إدارة المخزون وسلاسل الإمداد، وبوابات عملاء ووكالات زراعية مخصصة عبر نطاقات فرعية.',
    defaultBudgetUsd: 1500,
    targetMarkets: ['Sana\'a', 'Ibb & Dhamar', 'Taiz & Aden', 'Yemeni Agricultural Agencies'],
  },
  {
    slug: 'events-ye',
    nameEn: 'EventLedger (Events YE)',
    nameAr: 'إيفنت ليدجر — إدارة القاعات والمناسبات',
    url: 'https://events-ye.services/ar',
    sectorEn: 'Venues, Weddings & Conferences SaaS',
    sectorAr: 'إدارة قاعات الأفراح والمؤتمرات والفعاليات',
    summaryEn:
      'Integrated cloud platform for managing wedding halls, conference centers, bookings, contracts, event billing, and an interactive customer portal across Yemen.',
    summaryAr:
      'منصة سحابية متكاملة لإدارة قاعات الأفراح والمؤتمرات والمناسبات، تشمل إدارة الحجوزات والعقود والفوترة وبوابة عملاء تفاعلية مخصصة للسوق اليمني.',
    defaultBudgetUsd: 1200,
    targetMarkets: ['Sana\'a', 'Aden', 'Taiz & Mukalla', 'Yemeni Diaspora Booking Events'],
  },
  {
    slug: 'trading-ye',
    nameEn: 'Trading YE',
    nameAr: 'تريدنج اليمن — منصة التجارة والتوزيع',
    url: 'https://trading-ye.online/',
    sectorEn: 'B2B Commercial Trading & Wholesale',
    sectorAr: 'التجارة الإلكترونية والجملة والتوزيع',
    summaryEn:
      'Digital commercial trading and wholesale operations platform serving importers, wholesalers, and retail merchants across Yemen with streamlined order and inventory workflows.',
    summaryAr:
      'منصة رقمية للتجارة والتوزيع والجملة تخدم المستوردين وتجار الجملة والتجزئة في اليمن مع إدارة منظمة للطلبات والمخزون والحسابات التجارية.',
    defaultBudgetUsd: 1500,
    targetMarkets: ['Sana\'a', 'Aden & Hodeidah', 'Mukalla', 'Regional Importers'],
  },
  {
    slug: 'spareparts-ye',
    nameEn: 'SpareParts YE',
    nameAr: 'قطع غيار اليمن — سوق وتوريد قطع الغيار',
    url: 'https://spareparts-ye.online/',
    sectorEn: 'Automotive & Heavy Equipment Parts',
    sectorAr: 'قطع غيار السيارات والمعدات الثقيلة',
    summaryEn:
      'Online spare parts catalog, sourcing, and dealer trade platform connecting workshops, fleet owners, and automotive/heavy machinery parts distributors across Yemen.',
    summaryAr:
      'منصة إلكترونية لكتالوجات وتوريد قطع غيار السيارات والمعدات الثقيلة تربط الورش وملاك الأساطيل بموزعي ومستوردي قطع الغيار في اليمن.',
    defaultBudgetUsd: 1400,
    targetMarkets: ['Sana\'a', 'Aden', 'Taiz & Ibb', 'Workshop & Fleet Operators'],
  },
  {
    slug: 'trucker-ye',
    nameEn: 'Trucker YE',
    nameAr: 'تراكر اليمن — النقل والشحن والأساطيل',
    url: 'https://trucker-ye.online/',
    sectorEn: 'Freight Logistics & Trucking Dispatch',
    sectorAr: 'الشحن البري والنقل الثقيل وتنسيق الأساطيل',
    summaryEn:
      'Digital trucking, freight dispatch, and transport coordination platform linking cargo shippers, fleet operators, and commercial truck drivers across Yemen and cross-border trade corridors.',
    summaryAr:
      'منصة رقمية لتنسيق الشحن البري والنقل الثقيل وربط أصحاب البضائع ومشغلي الأساطيل بسائقي الشاحنات عبر محافظات اليمن وخطوط التجارة الحدودية.',
    defaultBudgetUsd: 1600,
    targetMarkets: ['Aden Port Corridor', 'Sana\'a & Hodeidah', 'Al-Wadiah Border Corridor', 'Commercial Fleet Owners'],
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
