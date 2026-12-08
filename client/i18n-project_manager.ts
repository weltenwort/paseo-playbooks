export const projectManagerEn = {
  rich: {
    load: "Load image from {{host}}",
    loadHint: "Remote images are not loaded until you ask: the address can carry data out.",
    loading: "Loading image…",
    failed: "Image not shown: {{reason}}",
    alt: "Image: {{alt}}",
    reasonScheme: "this kind of address is not allowed",
    reasonTooLarge: "too large or too many images",
    reasonFormat: "only PNG, JPEG, GIF and WebP are shown",
    reasonInvalid: "invalid address",
    reasonRead: "the file cannot be read from here",
    tableTruncated: "Table shortened.",
  },
} as const;

export const projectManagerFr = {
  rich: {
    load: "Charger l'image depuis {{host}}",
    loadHint: "Les images distantes ne sont chargées qu'à votre demande : l'adresse peut faire sortir des données.",
    loading: "Chargement de l'image…",
    failed: "Image non affichée : {{reason}}",
    alt: "Image : {{alt}}",
    reasonScheme: "ce type d'adresse n'est pas autorisé",
    reasonTooLarge: "trop volumineuse ou trop d'images",
    reasonFormat: "seuls PNG, JPEG, GIF et WebP sont affichés",
    reasonInvalid: "adresse invalide",
    reasonRead: "le fichier n'est pas lisible d'ici",
    tableTruncated: "Tableau raccourci.",
  },
} as const;

export const projectManagerZh = {
  rich: {
    load: "从 {{host}} 加载图片",
    loadHint: "远程图片只在你要求时才加载：地址可能带出数据。",
    loading: "正在加载图片…",
    failed: "图片未显示：{{reason}}",
    alt: "图片：{{alt}}",
    reasonScheme: "不允许这种地址",
    reasonTooLarge: "图片过大或过多",
    reasonFormat: "仅显示 PNG、JPEG、GIF 和 WebP",
    reasonInvalid: "地址无效",
    reasonRead: "无法从此处读取该文件",
    tableTruncated: "表格已截断。",
  },
} as const;
