export const SECTIONS = [
  {
    id: 'accessibility',
    title: 'Erişilebilirlik',
    step: 'Erişilebilirlik denetimi',
    description: 'WCAG 2.2 AA kriterleri ve temel yardımcı teknoloji desteği.',
  },
  {
    id: 'performance',
    title: 'Performans',
    step: 'Performans ölçümü',
    description: 'Core Web Vitals (LCP, CLS, TBT), sayfa ağırlığı ve görsel optimizasyonu. Değerler tek bir laboratuvar yüklemesinden ölçülür.',
  },
  {
    id: 'navigation',
    title: 'Navigasyon derinliği',
    step: 'Navigasyon derinliği',
    description: 'Hedef sayfaya ulaşmak için gereken en az tıklama sayısı.',
  },
  {
    id: 'typography',
    title: 'Tipografi ve UX uyumu',
    step: 'Tipografi ve UX kuralları',
    description: 'Okunabilirlik, içerik hiyerarşisi ve arayüz kuralları.',
  },
  {
    id: 'mobile',
    title: 'Mobil kullanılabilirlik',
    step: 'Mobil kullanılabilirlik',
    description: '375 px genişlikte viewport etiketi, yakınlaştırma izni, yatay taşma ve dokunma hedeflerinin boyut ve aralığı.',
  },
  {
    id: 'color',
    title: 'Renk ve kontrast',
    step: 'Renk ve kontrast',
    description: 'Renk paletinin tutarlılığı, form öğeleri ve düğmelerin arka plana karşı kontrastı ve koyu mod desteği.',
  },
  {
    id: 'forms',
    title: 'Formlar',
    step: 'Form denetimi',
    description: 'Form alanlarının etiketleri, hata mesajı bağlantıları, otomatik doldurma ve doğru giriş türleri. Sayfada form yoksa bu bölüm gösterilmez.',
  },
  {
    id: 'hierarchy',
    title: 'Görsel hiyerarşi',
    step: 'Görsel hiyerarşi',
    description: 'Boşlukların tutarlı bir ölçeğe uyması, ilk ekranda belirgin bir ana eylem ve sayfanın amacını anlatan içerik.',
  },
  {
    id: 'errors',
    title: 'Hata tespiti',
    step: 'Hata tespiti',
    description: 'Konsol hataları, başarısız istekler ve bozuk bağlantılar.',
  },
  {
    id: 'generic',
    title: 'Generic Design Score',
    step: 'Generic Design Score',
    description:
      'Şablon benzeri görsel kalıpları ölçer, sitenin yapay zekâ ile yapıldığını kanıtlamaz. Genel puana dahil değildir.',
  },
];

export const HOW_IT_WORKS = [
  ['Adresi girin', 'Analiz etmek istediğiniz sitenin adresini ve isterseniz ulaşılması gereken hedef sayfayı yazın.'],
  ['Site incelenir', 'Sayfa arka planda bir tarayıcıda açılır ve ölçümler sırayla çalışır. Bu işlem genellikle bir dakikadan kısa sürer.'],
  ['Raporu okuyun', 'Genel puanı, bölüm puanlarını, ölçümleri ve önerileri görün. Raporu PDF olarak indirebilir, geçmişten tekrar açabilirsiniz.'],
];

export const STATUS_LABELS = {
  waiting: 'Bekliyor',
  running: 'Çalışıyor',
  done: 'Tamamlandı',
  skipped: 'Uygulanamaz',
  failed: 'Başarısız',
};

export const SEVERITY_ORDER = ['critical', 'serious', 'moderate', 'minor'];

export const SEVERITY_LABELS = {
  critical: 'Kritik',
  serious: 'Ciddi',
  moderate: 'Orta',
  minor: 'Küçük',
};

export const VIEW_TITLES = {
  home: 'UXray',
  loading: 'Site analiz ediliyor | UXray',
  report: 'Kalite raporu | UXray',
  history: 'Analiz geçmişi | UXray',
  criteria: 'Puanlama ölçütleri | UXray',
};

export const INVALID_URL_MESSAGE = 'Geçerli bir http veya https adresi girin.';
export const NETWORK_ERROR_MESSAGE = 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.';

export const formatDate = (iso) =>
  new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso));
