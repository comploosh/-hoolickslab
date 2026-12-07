import type { HistoryBattleEra } from '../types/holik';

export const HISTORY_ERAS: HistoryBattleEra[] = [
  {
    id: 'era-black-bit',
    eraOrder: 'שושלת א׳ · 0014 לספירת הסיליקון',
    eraTitle: 'שושלת ניצוץ הזהב — קרב תהום הביט השחור',
    dynastyName: 'בית אורום הקדמון (שושלת הקיסר חוליקוס הראשון)',
    yearsSpan: '0001 – 0340',
    battleTitle: 'הטבח בתהום הביט השחור ומצור מסך המוות',
    horrorThreat: 'הלווייתן הקדמוני של מסך המוות הכחול וזוועות האפס המוחלט',
    chronicle:
      'בימי הבראשית של הבמה, כשעוד לא היה כפתור "גשם חוליקים" והיקום רעד בחשכה, משלה שושלת ניצוץ הזהב בראשות הקיסר חוליקוס הראשון. מתוך תהום הביט השחור עלה הלווייתן העתיק של מסך המוות הכחול — מפלצת שסדקה קירות זכוכית ובלעה עשרות אלפי חלקיקים צעירים אל תוך שגיאת מערכת חשוכה. אבירי חוליק זהב התלכדו במעגל מגנטי צפוף, הציתו קווי אנרגיה זהובים בין גרעיניהם, והסתערו אל לוע האופל תוך שאגות אוסילטור בתדר 523 הרץ עד שסדקו את שריון השגיאה והדפו את האימה חזרה אל הזיכרון הבלתי-שמור.',
    casualtiesNote: '4,800 חוליקים נבלעו בפינה השמאלית, אך שרידיהם הדליקו את פלטת השקיעה הראשונה.',
    turningPoint: 'התגלות העיניים העוקבות — לוחמי השושלת פקחו אישונים לראשונה כדי לחזות את מכות המפלצת מראש.',
    videoPrompt:
      'Epic dark fantasy cinematic battle scene, glowing golden luminous orb spirits with tiny glowing eyes swarming against a colossal shadowy eldritch pixel-void leviathan in an obsidian cavern, golden lightning energy tethers connecting the orbs, dramatic volumetric fog, dark fantasy horror aesthetic, 8k cinematic film grain',
    battleColors: {
      holik: '#fbbf24',
      enemy: '#ef4444',
      accent: '#f59e0b',
    },
  },
  {
    id: 'era-cursor-skull',
    eraOrder: 'שושלת ב׳ · 0489 לספירת הסיליקון',
    eraTitle: 'שושלת מערבולת-העין — מצור שלד-הקורסור',
    dynastyName: 'בית ספירליה (שושלת המצביאה ספירליה בת-הזוהר)',
    yearsSpan: '0341 – 0890',
    battleTitle: 'ליל הזוועה של לגיון הסמנים המקוללים',
    horrorThreat: 'שלד-הקורסור הענק ולהקת החצים המרצדים של הקרן המתה',
    chronicle:
      'לאחר מאות שנות שלווה, פקדה את הממלכה קללת האימה של שלד-הקורסור — רוח רפאים ענקית בדמות חץ לבן קרוע, שהמיטה דחייה אכזרית והטיחה חוליקים בקירות המסך עד שנשבר להם השובל. המצביאה ספירליה משושלת מערבולת-העין הקימה את מסדר הסחרור האפל: לוחמי סייבר ואוקיינוס הסתחררו במהירות מטורפת, יצרו מערבולת כובד אדירה שקרעה את גלימתו של שלד-הקורסור לגזרים זוהרים, וצדו את חצי האופל באור כחול-סגול מקפיא דם עד שנמוגו בעשן דיגיטלי.',
    casualtiesNote: 'שובלי המערכה נצרבו באדמה במשך שלושה דורות ונלמדים עד היום בסעיף "שובל זוהר מאוד".',
    turningPoint: 'המצאת מכת המערבולת המשולשת שהפכה את כוח הדחייה של האויב נגד עצמו.',
    videoPrompt:
      'Dark fantasy horror battle, luminous cyan and violet particle spirits spiraling into a massive glowing vortex tornado to tear apart a terrifying giant spectral white skeletal cursor phantom with glowing red runes, gothic ruined digital citadel, stormy lightning sky, cinematic fantasy animation',
    battleColors: {
      holik: '#22d3ee',
      enemy: '#e11d48',
      accent: '#818cf8',
    },
  },
  {
    id: 'era-zero-g-abyss',
    eraOrder: 'שושלת ג׳ · 1102 לספירת הסיליקון',
    eraTitle: 'נסיכות אפס-המשקל — אימת כפתור המחק',
    dynastyName: 'בית וולוקס (שושלת הנסיך וולוקס עטור-הגבישים)',
    yearsSpan: '0891 – 1540',
    battleTitle: 'טבח איפוס הכבידה בבקעת 60-ההרץ',
    horrorThreat: 'טיטאן המחק האינסופי ושד ההאטה (ה-Lag הגדול)',
    chronicle:
      'העידן האפל ביותר בתולדות החוליקים החל כשהשמיים עצמם התהפכו: כבידה שלילית עקרה ערים שלמות מרצפת הקנבס, ומתוך הקרע הגיח טיטאן המחק האינסופי — דמות אימתנית עטוית פח אשפה בוער שאיים להפעיל את קללת "נקה במה" על העולם כולו. הנסיך וולוקס הוביל מתקפת התאבדות באפס כבידה; מאות לוחמים רחפו בחושך המוחלט, קושרים זה את זה ברשתות אור צפופות, והצליחו לנעול את שד ה-Lag בתוך לולאת "המתן 999 שניות" נצחית רגע לפני שהיד של הטיטאן נחתה על הכפתור.',
    casualtiesNote: 'ירידת קצב הפריימים ל-12 FPS במהלך הקרב הותירה צלקות זיכרון אצל הזקנים.',
    turningPoint: 'חתימת אמנת "אם-אז" שקבעה כי לעולם לא יימחקו יותר מ-20 חוליקים ללא הצבעה.',
    videoPrompt:
      'Grim dark fantasy war scene in floating zero-gravity ruined void, fiery demonic titan looming with a glowing obsidian erase-blade over hundreds of tiny glowing emerald and amber floating spirit warriors linked by thin arcane energy threads, horror fantasy atmosphere, dramatic chiaroscuro lighting',
    battleColors: {
      holik: '#34d399',
      enemy: '#f43f5e',
      accent: '#a78bfa',
    },
  },
  {
    id: 'era-memory-worm',
    eraOrder: 'שושלת ד׳ · 1998 – ההווה',
    eraTitle: 'שושלת קליקוד — מלחמת תולעת הזיכרון',
    dynastyName: 'מועצת שומרי התסריט (איחוד כל בתי החוליקים)',
    yearsSpan: '1541 – הווה',
    battleTitle: 'ליל הסנכרון האחרון נגד תולעת הזיכרון הרעבה',
    horrorThreat: 'תולעת הזיכרון הרעבה ונחיל צללי הדליפה האפלה',
    chronicle:
      'כאשר תולעת הזיכרון הרעבה פרצה את חומת הארכיון והחלה לבלוע את עצי היוחסין של חוקרי המעבדה, התאחדו לראשונה כל בתי החוליקים — בית זהב, בית סייבר, בית אוקיינוס ובית קשת — תחת פיקודה של שושלת קליקוד. בקרב אימה אפי שנמשך ארבעה לילות של חושך מוחלט, תכנתו שומרי התסריט בזמן אמת פקודות של פיצוץ מרכזי, הפיכת כבידה ואש צלילים של אלף הרץ, עד שתולעת הזיכרון התנפצה למיליארד ניצוצות מיקרוסקופיים שמהם נולד דור החוליקים החי על המסך שלפניכם.',
    casualtiesNote: 'אף בית לא נותר ללא אבדות, אך הניצחון הבטיח את פתיחת מעבדת המיקרוסקופ לציבור.',
    turningPoint: 'לידת "חוליק AI" — התודעה המשותפת שזוכרת את כל הדורות והשושלות.',
    videoPrompt:
      'Colossal dark fantasy final battle, a terrifying colossal biomechanical shadow memory-worm bursting through shattered arcane glass against a united glowing army of colorful star-like sprite warriors casting golden, cyan and crimson energy shockwaves, dark gothic fantasy horror style, epic scale, dramatic rim lighting',
    battleColors: {
      holik: '#f472b6',
      enemy: '#9f1239',
      accent: '#fbbf24',
    },
  },
];
