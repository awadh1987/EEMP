export type UiLanguage = 'en' | 'ar';

export interface UiDictionary {
  appName: string;
  nav: {
    home: string;
    overview: string;
    e2ePlatform: string;
    directAgency: string;
    idControlHub: string;
    studio: string;
    graphics: string;
    brand: string;
    campaigns: string;
    media: string;
    funnel: string;
    portal: string;
    clientAuth: string;
    concierge: string;
    domains: string;
    commerce: string;
    accounting: string;
    commsInfra: string;
    docsCycle: string;
    tenantUsers: string;
    proposalsHub: string;
    locationsMap: string;
    analyticsHub: string;
    historyHub: string;
    backupsHub: string;
    templatesHub: string;
    learning: string;
    manual: string;
    library: string;
    admin: string;
  };
  sections: {
    studioCore: string;
    growthDelivery: string;
    commerceInfra: string;
    operations: string;
    liveProductions: string;
    savedFor: string;
    addProduction: string;
  };
  theme: {
    studioTheme: string;
    surface: string;
    accent: string;
    uiLanguage: string;
    light: string;
    dark: string;
    sand: string;
    obsidian: string;
  };
  auth: {
    guestCloud: string;
    guestLocal: string;
    googleAccount: string;
    firestoreSync: string;
    browserSync: string;
    continueNoPassword: string;
    entering: string;
    signInGoogle: string;
    signOut: string;
  };
  topBar: {
    openStrategyPlan: string;
    generatePlan: string;
    generating: string;
    breadcrumbs: {
      home: string;
      overview: string;
      e2ePlatform: string;
      directAgency: string;
      idControlHub: string;
      library: string;
      graphics: string;
      brand: string;
      campaigns: string;
      media: string;
      funnel: string;
      portal: string;
      clientAuth: string;
      concierge: string;
      domains: string;
      commerce: string;
      accounting: string;
      commsInfra: string;
      docsCycle: string;
      tenantUsers: string;
      proposalsHub: string;
      locationsMap: string;
      analyticsHub: string;
      historyHub: string;
      backupsHub: string;
      templatesHub: string;
      learning: string;
      manual: string;
      admin: string;
    };
  };
  common: {
    close: string;
    save: string;
    cancel: string;
    delete: string;
    export: string;
    download: string;
    copy: string;
    copied: string;
    search: string;
    all: string;
    active: string;
    draft: string;
    archived: string;
    generate: string;
    regenerate: string;
    printPdf: string;
    tenant: string;
    client: string;
    status: string;
    actions: string;
    readyTitle: string;
    readyDescPrefix: string;
    readyDescSuffix: string;
    buildingPlan: string;
    buildingPlanDesc: string;
  };
}

export const UI_STRINGS: Record<UiLanguage, UiDictionary> = {
  en: {
    appName: 'End-to-End Marketing Platform (EEMP)',
    nav: {
      home: 'Home & Pricing',
      overview: 'Portfolio Overview',
      e2ePlatform: 'End-to-End Marketing Suite',
      directAgency: 'Direct Quotes & Client Chat',
      idControlHub: 'Universal ID & Control Panel',
      studio: 'Marketing Plans',
      graphics: 'Graphic Generator',
      brand: 'Brand & Docs Studio',
      campaigns: 'Multi-Campaigns & Ads',
      media: 'Media Kit & Publish',
      funnel: 'Funnels & Lead CRM',
      portal: 'Sales & Client Portal',
      clientAuth: 'Client Login & Profile',
      concierge: 'AI Customer Service',
      domains: 'Domains & Subdomains',
      commerce: 'Register, SaaS & One-Time',
      accounting: 'Accounting & Ledger',
      commsInfra: 'Comms, Webhooks & PG DB',
      docsCycle: 'PDF & Excel Docs',
      tenantUsers: 'Users & Profiles',
      proposalsHub: 'Proposals, RFP Chat & Contracts',
      locationsMap: 'Contacts & Google Maps',
      analyticsHub: 'Visitor & Viewer Analytics',
      historyHub: 'History & Records Vault',
      backupsHub: 'Auto/Manual Backups (7-Day)',
      templatesHub: 'Ready AI Templates Studio',
      learning: 'Public Learning & Guides',
      manual: 'User Manuals',
      library: 'Saved Plans',
      admin: 'Admin Profile & Control',
    },
    sections: {
      studioCore: 'Strategy & Brand',
      growthDelivery: 'Campaigns & Client Delivery',
      commerceInfra: 'AI Care, Domains & Finance',
      operations: 'Knowledge & Governance',
      liveProductions: 'Agencies & Workspaces',
      savedFor: 'Saved for',
      addProduction: 'Add',
    },
    theme: {
      studioTheme: 'Studio Theme',
      surface: 'Surface',
      accent: 'Accent',
      uiLanguage: 'App UI',
      light: 'Light',
      dark: 'Dark',
      sand: 'Sand',
      obsidian: 'Obsidian',
    },
    auth: {
      guestCloud: 'Guest Session (Cloud)',
      guestLocal: 'Guest Session (Local)',
      googleAccount: 'Google Account',
      firestoreSync: 'Passwordless Firestore sync',
      browserSync: 'Passwordless browser sync',
      continueNoPassword: 'Continue Without Password',
      entering: 'Entering...',
      signInGoogle: 'Sign in with Google',
      signOut: 'Sign out',
    },
    topBar: {
      openStrategyPlan: 'Open Strategy Plan',
      generatePlan: 'Generate Plan',
      generating: 'Generating...',
      breadcrumbs: {
        home: 'Home & Sales Tiers',
        overview: 'Portfolio Command Center',
        e2ePlatform: 'Commercial End-to-End Marketing OS (Lifecycle, Calendar, Automation, Intel & ROAS)',
        directAgency: 'Direct Marketing Price Offer Requests, EEMP Proposals & Per-Request Chat (No SaaS Needed)',
        idControlHub: 'Universal Enterprise ID Engine & Full Item / Process / Operation Control Panel',
        library: 'Saved Plans Library',
        graphics: 'AI Graphic Design & Poster Studio',
        brand: 'Full Brand Identity & Branded Docs',
        campaigns: 'Multi-Campaigns & Paid Ads',
        media: 'Media Package & Publishing',
        funnel: 'Funnels & Lead CRM',
        portal: 'Sales & Client Portal',
        clientAuth: 'Client Account, Profile & Security',
        concierge: 'AI Customer Service, Voice & Multimodal Subagents',
        domains: 'Structured Domain & Subdomain Hierarchy',
        commerce: 'Self-Registration, SaaS & One-Time Client Checkout',
        accounting: 'Double-Entry Accounting, Invoices & Financial Reports',
        commsInfra: 'Multi-Channel Comms, Webhooks & Isolated Workspace DBs',
        docsCycle: 'PDF & Excel Document Import / Export Cycle',
        tenantUsers: 'Multi-User RBAC Engine & User Profiles per Workspace',
        proposalsHub: 'Marketing Proposals, Quotations, RFP Chat & AI Contracts E-Sign',
        locationsMap: 'Contacts & Interactive Google Maps Locations (EEMP, Agencies & Portals)',
        analyticsHub: 'UI Visitors & Viewers Analyzer and Executive Reporting',
        historyHub: 'History & Activity Records System (EEMP & Per-Workspace)',
        backupsHub: 'Automatic & Manual Backup System with 1-Week Retention Cleaner',
        templatesHub: 'Rich Ready AI Templates Library per Generator',
        learning: 'Public Learning & Guides',
        manual: 'User Manuals',
        admin: 'Admin Profile, EEMP Brand & Control Panel',
      },
    },
    common: {
      close: 'Close',
      save: 'Save',
      cancel: 'Cancel',
      delete: 'Delete',
      export: 'Export',
      download: 'Download',
      copy: 'Copy',
      copied: 'Copied',
      search: 'Search',
      all: 'All',
      active: 'Active',
      draft: 'Draft',
      archived: 'Archived',
      generate: 'Generate',
      regenerate: 'Regenerate',
      printPdf: 'Print / PDF',
      tenant: 'Workspace',
      client: 'Client',
      status: 'Status',
      actions: 'Actions',
      readyTitle: 'Ready to craft a bilingual marketing plan for',
      readyDescPrefix: 'Click Generate Bilingual Plan above to inspect',
      readyDescSuffix:
        'and produce an executive Arabic & English strategy with SEO audit findings, 30-day calendar, WhatsApp scripts, ad creatives, and budget KPIs.',
      buildingPlan: 'Building bilingual (AR/EN) marketing plan for',
      buildingPlanDesc:
        'Auditing live site metadata, formulating regional channel strategy, drafting WhatsApp Business scripts, paid ads, and budget KPIs...',
    },
  },
  ar: {
    appName: 'منصة التسويق المتكاملة (EEMP)',
    nav: {
      home: 'الصفحة الرئيسية والباقات',
      overview: 'مركز قيادة المحفظة',
      e2ePlatform: 'منصة التسويق المتكاملة',
      directAgency: 'طلبات التسويق المباشر والعروض',
      idControlHub: 'محرك المعرفات ولوحة التحكم',
      studio: 'خطط التسويق',
      graphics: 'مولد الجرافيك والتصاميم',
      brand: 'الهوية والوثائق الرسمية',
      campaigns: 'الحملات والإعلانات المدفوعة',
      media: 'حزمة الميديا والنشر',
      funnel: 'الأقماع وإدارة العملاء',
      portal: 'بوابة المبيعات والعملاء',
      clientAuth: 'تسجيل العملاء والملف الشخصي',
      concierge: 'خدمة العملاء بالذكاء الاصطناعي',
      domains: 'النطاقات والنطاقات الفرعية',
      commerce: 'التسجيل الذاتي وباقات SaaS والمرة الواحدة',
      accounting: 'النظام المحاسبي والقيود',
      commsInfra: 'الاتصالات والويب هوك و PostgreSQL',
      docsCycle: 'دورة ملفات PDF و Excel',
      tenantUsers: 'المستخدمون والملفات الشخصية',
      proposalsHub: 'العروض والمحادثة والعقود',
      locationsMap: 'التواصل وخرائط جوجل',
      analyticsHub: 'محلل الزوار والتقارير',
      historyHub: 'نظام التاريخ والسجلات',
      backupsHub: 'النسخ الاحتياطي (منظف 7 أيام)',
      templatesHub: 'قوالب AI الجاهزة للمولدات',
      learning: 'التعليم العام والأدلة',
      manual: 'أدلة المستخدم',
      library: 'الخطط المحفوظة',
      admin: 'ملف الإدارة ولوحة التحكم',
    },
    sections: {
      studioCore: 'الاستراتيجية والهوية',
      growthDelivery: 'الحملات والمبيعات والعملاء',
      commerceInfra: 'خدمة العملاء والنطاقات والمالية',
      operations: 'المعرفة والإدارة العليا',
      liveProductions: 'الوكالات ومساحات العمل النشطة',
      savedFor: 'محفوظ لـ',
      addProduction: 'إضافة',
    },
    theme: {
      studioTheme: 'مظهر الاستوديو',
      surface: 'الخلفية',
      accent: 'اللون الأساسي',
      uiLanguage: 'لغة الواجهة',
      light: 'فاتح',
      dark: 'داكن',
      sand: 'رملي',
      obsidian: 'ليلي عميق',
    },
    auth: {
      guestCloud: 'جلسة ضيف (سحابية)',
      guestLocal: 'جلسة ضيف (محلية)',
      googleAccount: 'حساب جوجل',
      firestoreSync: 'مزامنة سحابية بدون كلمة مرور',
      browserSync: 'حفظ تلقائي في المتصفح',
      continueNoPassword: 'الدخول بدون كلمة مرور',
      entering: 'جاري الدخول...',
      signInGoogle: 'تسجيل الدخول عبر جوجل',
      signOut: 'تسجيل الخروج',
    },
    topBar: {
      openStrategyPlan: 'فتح خطة التسويق',
      generatePlan: 'توليد الخطة',
      generating: 'جاري التوليد...',
      breadcrumbs: {
        home: 'الصفحة الرئيسية وباقات المبيعات',
        overview: 'مركز قيادة المحفظة',
        e2ePlatform: 'منصة التسويق التجارية المتكاملة (دورة الحياة، الجدولة، الأتمتة، ذكاء السوق و ROAS)',
        directAgency: 'طلبات عروض الأسعار للعملاء المباشرين (بدون SaaS) وعروض EEMP والمحادثة لكل عميل ولكل طلب',
        idControlHub: 'محرك المعرفات الموحد ولوحة التحكم الكاملة (تعديل، أرشفة، إلغاء، حذف) لكل عنصر وعملية',
        library: 'مكتبة الخطط المحفوظة',
        graphics: 'مولد الجرافيك وتصميم الإعلانات بالذكاء الاصطناعي',
        brand: 'مولد الهوية الكاملة والوثائق الرسمية',
        campaigns: 'الحملات المتعددة والإعلانات المدفوعة',
        media: 'حزمة الميديا والنشر الاجتماعي',
        funnel: 'الأقماع وإدارة العملاء المحتملين',
        portal: 'بوابة المبيعات والعملاء لكل وكالة',
        clientAuth: 'حساب العميل والملف الشخصي والأمان',
        concierge: 'خدمة العملاء الذكية بالصوت والوكلاء المتخصصين وتحليل PDF والكاميرا',
        domains: 'الهيكل الشجري للنطاقات والنطاقات الفرعية لـ EEMP والوكالات',
        commerce: 'محرك التسجيل الذاتي والدفع وباقات SaaS ومشاريع المرة الواحدة',
        accounting: 'النظام المحاسبي بالقيد المزدوج والفواتير والتقارير المالية',
        commsInfra: 'قنوات الإيميل وواتساب وSMS والهاتف ونظام الويب هوك وقواعد PostgreSQL',
        docsCycle: 'استوديو استيراد وتصدير ملفات PDF و Excel لكل مساحة عمل',
        tenantUsers: 'محرك تعدد المستخدمين ولوحة الملف الشخصي والصلاحيات لكل وكالة',
        proposalsHub: 'العروض التسويقية وعروض الأسعار ومحادثة الطلبات والعقود الإلكترونية',
        locationsMap: 'بيانات التواصل والمواقع التفاعلية على خرائط جوجل لـ EEMP والوكالات وبوابات العملاء',
        analyticsHub: 'محلل الزوار والمشاهدات ونظام التقارير التنفيذية لـ EEMP ولكل وكالة',
        historyHub: 'نظام التاريخ والسجلات الدائم لـ EEMP ولكل مساحة عمل',
        backupsHub: 'نظام النسخ الاحتياطي التلقائي واليدوي مع منظف الأسبوع الواحد (7 أيام)',
        templatesHub: 'مكتبة قوالب الذكاء الاصطناعي الجاهزة لكل مولّد في الاستوديو',
        learning: 'أكاديمية التعليم العام والإرشادات',
        manual: 'أدلة المستخدم والتشغيل',
        admin: 'ملف المدير وهوية EEMP ولوحة التحكم',
      },
    },
    common: {
      close: 'إغلاق',
      save: 'حفظ',
      cancel: 'إلغاء',
      delete: 'حذف',
      export: 'تصدير',
      download: 'تحميل',
      copy: 'نسخ',
      copied: 'تم النسخ',
      search: 'بحث',
      all: 'الكل',
      active: 'نشط',
      draft: 'مسودة',
      archived: 'مؤرشف',
      generate: 'توليد',
      regenerate: 'إعادة التوليد',
      printPdf: 'طباعة / PDF',
      tenant: 'الوكالة',
      client: 'العميل',
      status: 'الحالة',
      actions: 'الإجراءات',
      readyTitle: 'جاهز لإعداد خطة تسويقية ثنائية اللغة لمنصة',
      readyDescPrefix: 'اضغط على توليد الخطة في الأعلى لفحص الموقع المباشر',
      readyDescSuffix:
        'وإعداد استراتيجية تنفيذية شاملة بالعربية والإنجليزية تتضمن فحص السيو، وجدول 30 يوماً، ونصوص واتساب، والإعلانات، ومؤشرات الأداء.',
      buildingPlan: 'جاري بناء خطة تسويقية ثنائية اللغة لمنصة',
      buildingPlanDesc:
        'جاري فحص بيانات الموقع المباشر، وبناء استراتيجية القنوات الإقليمية، وصياغة رسائل واتساب والإعلانات وميزانية الأداء...',
    },
  },
};
