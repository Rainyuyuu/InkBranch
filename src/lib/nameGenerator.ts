import type { Character } from '../types/novel';
import { splitFrontmatter } from './frontmatter';
import { makeId } from './id';
import {
  getNameGeneratorCorpus,
  type CharEra,
  type CharGender,
  type CharMood,
  type ChineseCharEntry,
  type ChineseGenreTag,
  type ForeignNameEntry,
  type JapaneseNameEntry,
  type NameGeneratorCorpus,
  type StyledPhraseEntry,
  type SurnameEntry,
} from './nameGeneratorData';
import { loadVaultStorage, saveVaultStorage } from './storage';

// ============================================================================
// 公共类型契约
// ============================================================================

export type NameGenreId =
  | 'modern'
  | 'wuxia'
  | 'pseudo_east'
  | 'western'
  | 'japanese'
  | 'cthulhu'
  | 'republic'
  | 'cyber'
  | 'folk';

export type NameGender = 'any' | 'male' | 'female' | 'neutral';
export type NameMood = 'any' | 'everyday' | 'scholar' | 'aloof' | 'sharp' | 'eerie';
export type NameEra = 'any' | 'youth' | 'adult' | 'elder';
export type NameLengthMode = 'auto' | 'short' | 'full' | 'compound';
export type NameFusionMode = 'mix' | 'splice';
export type FixedGivenPos = 'any' | 'first' | 'last';
export type CustomBankMode = 'mix' | 'only';

export interface NameGenreMeta {
  id: NameGenreId;
  group: 'core' | 'specialty';
  zh: string;
  en: string;
  descZh: string;
  descEn: string;
  supportsEra?: boolean;
  supportsCompoundSurname?: boolean;
  supportsShortFullToggle?: boolean;
  aliasLabelZh: string;
  aliasLabelEn: string;
}

export const NAME_GENRES: NameGenreMeta[] = [
  {
    id: 'modern',
    group: 'core',
    zh: '现代都市',
    en: 'Modern',
    descZh: '贴合现实生活质感，区分青年/中年/长辈年代感',
    descEn: 'Grounded contemporary Chinese names by generation',
    supportsEra: true,
    supportsCompoundSurname: true,
    supportsShortFullToggle: true,
    aliasLabelZh: '小名/英文名',
    aliasLabelEn: 'Nickname',
  },
  {
    id: 'wuxia',
    group: 'core',
    zh: '古风仙侠',
    en: 'Wuxia / Xianxia',
    descZh: '取自经典典籍雅字，限流高频刻板字，附字号道号',
    descEn: 'Classical Chinese names with courtesy titles',
    supportsCompoundSurname: true,
    supportsShortFullToggle: true,
    aliasLabelZh: '字/号/道号',
    aliasLabelEn: 'Courtesy Name',
  },
  {
    id: 'pseudo_east',
    group: 'core',
    zh: '架空轻异域',
    en: 'Pseudo-East',
    descZh: '无翻译腔的二至三字短名，兼具东方与异世质感',
    descEn: 'Lightly stylized 2–3 char fantasy names',
    supportsShortFullToggle: true,
    aliasLabelZh: '异称/称号',
    aliasLabelEn: 'Epithet',
  },
  {
    id: 'western',
    group: 'core',
    zh: '西幻欧式',
    en: 'Western Fantasy',
    descZh: '短译名优先，联动规范英文原名',
    descEn: 'European & fantasy names with original spelling',
    supportsShortFullToggle: true,
    aliasLabelZh: '英文原名',
    aliasLabelEn: 'Original Name',
  },
  {
    id: 'japanese',
    group: 'core',
    zh: '日系轻小说',
    en: 'Japanese',
    descZh: '真实日式姓氏与名成对组合，附罗马音',
    descEn: 'Authentic Japanese names with romaji',
    supportsShortFullToggle: true,
    aliasLabelZh: '罗马音',
    aliasLabelEn: 'Romaji',
  },
  {
    id: 'cthulhu',
    group: 'specialty',
    zh: '克苏鲁维多利亚',
    en: 'Cthulhu / Victorian',
    descZh: '1880–1930 英美老派调查员、学者与世家姓氏',
    descEn: '1880–1930 investigator & old-money names',
    supportsShortFullToggle: true,
    aliasLabelZh: '身份/头衔',
    aliasLabelEn: 'Title / Epithet',
  },
  {
    id: 'republic',
    group: 'specialty',
    zh: '民国复古',
    en: 'Republic Era',
    descZh: '近代文人、商贾、督军与闺秀气韵姓名与表字',
    descEn: 'Early 20th-century Chinese literati names',
    supportsCompoundSurname: true,
    supportsShortFullToggle: true,
    aliasLabelZh: '表字/笔名',
    aliasLabelEn: 'Pen Name',
  },
  {
    id: 'cyber',
    group: 'specialty',
    zh: '赛博科幻',
    en: 'Cyber / Sci-Fi',
    descZh: '冷硬短名叠加修饰词根×核心意象代号矩阵',
    descEn: 'Stark short names and procedural callsigns',
    supportsShortFullToggle: true,
    aliasLabelZh: '代号/编号',
    aliasLabelEn: 'Callsign',
  },
  {
    id: 'folk',
    group: 'specialty',
    zh: '民俗志怪',
    en: 'Folk / Jianghu',
    descZh: '冷朴民间姓名与鲜活江湖行当外号联动',
    descEn: 'Earthy folk names with jianghu nicknames',
    supportsShortFullToggle: true,
    aliasLabelZh: '绰号/行当称',
    aliasLabelEn: 'Nickname',
  },
];

export interface ParsedCustomNameBank {
  surnames: string[];
  givenAny: string[];
  givenMale: string[];
  givenFemale: string[];
  aliases: string[];
  fullNames: string[];
}

export interface NameGeneratorOptions {
  genres: NameGenreId[];
  fusionMode: NameFusionMode;
  gender: NameGender;
  mood: NameMood;
  era: NameEra;
  obscurity: number;
  lengthMode: NameLengthMode;
  includeAlias: boolean;
  fixedSurname: string;
  fixedGivenChar: string;
  fixedGivenPos: FixedGivenPos;
  customBank?: ParsedCustomNameBank;
  customBankMode?: CustomBankMode;
  count?: number;
}

export interface GeneratedNameCandidate {
  id: string;
  name: string;
  alias?: string;
  genre: NameGenreId;
  secondaryGenre?: NameGenreId;
  gender: 'male' | 'female' | 'neutral';
  pinyin?: string;
  note?: string;
  score: number;
}

export interface BookNameGeneratorPrefs {
  genres: NameGenreId[];
  fusionMode: NameFusionMode;
  gender: NameGender;
  mood: NameMood;
  era: NameEra;
  obscurity: number;
  lengthMode: NameLengthMode;
  includeAlias: boolean;
  customBankMode: CustomBankMode;
  customBankNotePath?: string;
  customBankText?: string;
  factionPresets?: Record<
    string,
    {
      genres?: NameGenreId[];
      fusionMode?: NameFusionMode;
      mood?: NameMood;
      obscurity?: number;
      fixedSurname?: string;
    }
  >;
}

// ============================================================================
// 内部工具函数
// ============================================================================

const PREFS_KEY_PREFIX = 'inkbranch:namegen:prefs:';
const POOL_KEY_PREFIX = 'inkbranch:namegen:pool:';

const VALID_GENRE_IDS = new Set<NameGenreId>(NAME_GENRES.map((g) => g.id));
const CHINESE_BASE_GENRES = new Set<NameGenreId>(['modern', 'wuxia', 'republic', 'folk']);
interface NameGenRuntime extends NameGeneratorCorpus {
  JAPANESE_SURNAME_LIST: JapaneseNameEntry[];
  COMPOUND_SURNAME_LIST: SurnameEntry[];
  GENRE_CORE_CHARS_CACHE: Map<ChineseGenreTag, ChineseCharEntry[]>;
  GENRE_CHARS_CACHE: Map<ChineseGenreTag, ChineseCharEntry[]>;
  ELEGANT_COMPOUND_SURNAMES: Set<string>;
  DISCOURAGED_GIVEN_CHARS: Set<string>;
  CHAR_ENTRY_MAP: Map<string, ChineseCharEntry>;
  GENRE_EXCLUDED_GIVEN_CHARS: Partial<Record<ChineseGenreTag, ReadonlySet<string>>>;
}

let cachedRuntime: NameGenRuntime | null = null;

function getNameGenRuntime(): NameGenRuntime {
  if (cachedRuntime) return cachedRuntime;
  const corpus = getNameGeneratorCorpus();
  const JAPANESE_SURNAME_LIST = [...corpus.JAPANESE_SURNAMES].sort((a, b) => b.zh.length - a.zh.length);
  const COMPOUND_SURNAME_LIST = corpus.SURNAMES.filter((s) => s.compound).sort(
    (a, b) => b.text.length - a.text.length
  );
  const GENRE_CORE_CHARS_CACHE = new Map<ChineseGenreTag, ChineseCharEntry[]>();
  const GENRE_CHARS_CACHE = new Map<ChineseGenreTag, ChineseCharEntry[]>();
  const ELEGANT_COMPOUND_SURNAMES = new Set([
    '欧阳', '上官', '司马', '司徒', '司空', '诸葛', '慕容', '皇甫', '令狐', '南宫',
    '东方', '西门', '独孤', '宇文', '长孙', '公孙', '百里', '轩辕', '闻人', '赫连',
    '澹台', '宗政', '濮阳', '淳于', '申屠', '夏侯', '尉迟', '钟离', '鲜于', '端木',
    '拓跋', '乐正', '纳兰', '贺兰', '完颜', '呼延', '微生', '左丘', '北堂', '南荣',
    '仲孙', '季孙', '太史', '东门', '南门', '梁丘', '谷梁', '闾丘', '哥舒', '即墨',
  ]);
  const DISCOURAGED_GIVEN_CHARS = new Set(
    '张王李赵刘陈杨黄周吴徐孙马朱胡郭何林高罗郑梁谢宋唐许韩邓冯曹彭曾肖田董袁潘于蒋蔡余杜叶程魏苏吕丁任卢姚沈钟姜崔谭陆范汪廖石金韦贾夏付方邹熊白孟秦邱侯江尹薛闫段雷龙黎史陶贺毛郝顾龚邵万钱严赖武戴莫孔向常煮碗汤盆锅勺筷酱醋酸辣咸甜婆婶爹爷娘哥弟姐妹姐闽赣鄂豫滇黔陇陕兖粤浙皖苏沪汴邺镐郢邯郸淄潍澧鄱邕岷沱涪崂亢氐兑巽艮坎午寅巳酉亥戌庚癸壬丙乙丁甲院店铺坊场厂馆哭泣'
      .split('')
  );
  const CHAR_ENTRY_MAP = new Map<string, ChineseCharEntry>(
    corpus.CHINESE_CHAR_POOL.map((c) => [c.char, c])
  );
  const GENRE_EXCLUDED_GIVEN_CHARS: Partial<Record<ChineseGenreTag, ReadonlySet<string>>> = {
    wuxia: new Set('娜妮莉莎萍红强勇军蔻笔册廊藓矗伐蛟蝉'.split('')),
    republic: new Set('蔻蕾娜妮莎藓廊矗伐'.split('')),
    folk: new Set('藓廊冕矗伐娜妮莉莎蔻'.split('')),
  };
  cachedRuntime = {
    ...corpus,
    JAPANESE_SURNAME_LIST,
    COMPOUND_SURNAME_LIST,
    GENRE_CORE_CHARS_CACHE,
    GENRE_CHARS_CACHE,
    ELEGANT_COMPOUND_SURNAMES,
    DISCOURAGED_GIVEN_CHARS,
    CHAR_ENTRY_MAP,
    GENRE_EXCLUDED_GIVEN_CHARS,
  };
  return cachedRuntime;
}

// 按精确槽位（题材 + 年代 + 性别 + 气质）收集零污染的手工精选汉字池
function getCuratedCharsForSelection(
  tag: ChineseGenreTag,
  era: NameEra,
  gender: 'male' | 'female' | 'neutral',
  mood: NameMood,
  surnameText: string
): ChineseCharEntry[] {
  const seen = new Set<string>();
  const out: ChineseCharEntry[] = [];
  const push = (list: ChineseCharEntry[]) => {
    for (const c of list) {
      if (seen.has(c.char)) continue;
      if (surnameText.includes(c.char)) continue;
      if (getNameGenRuntime().DISCOURAGED_GIVEN_CHARS.has(c.char)) continue;
      seen.add(c.char);
      out.push(c);
    }
  };

  for (const slot of getNameGenRuntime().CURATED_CHAR_SLOTS) {
    if (!slot.genres.includes(tag)) continue;
    if (tag === 'modern' && era !== 'any' && !slot.eras.includes(era as CharEra)) continue;
    if (tag === 'wuxia' && mood !== 'any' && !slot.moods.includes(mood as CharMood)) continue;
    if (!genderMatches(slot.g, gender)) continue;
    push(slot.chars);
  }
  if (out.length >= 16) return out;

  // 放宽 mood 限制
  for (const slot of getNameGenRuntime().CURATED_CHAR_SLOTS) {
    if (!slot.genres.includes(tag)) continue;
    if (tag === 'modern' && era !== 'any' && !slot.eras.includes(era as CharEra)) continue;
    if (!genderMatches(slot.g, gender)) continue;
    push(slot.chars);
  }
  if (out.length >= 12) return out;

  return getCharsForGenre(tag, true).filter((c) => !surnameText.includes(c.char));
}


function getCharsForGenre(tag: ChineseGenreTag, coreOnly: boolean): ChineseCharEntry[] {
  const cache = coreOnly ? getNameGenRuntime().GENRE_CORE_CHARS_CACHE : getNameGenRuntime().GENRE_CHARS_CACHE;
  let list = cache.get(tag);
  if (!list) {
    list = getNameGenRuntime().CHINESE_CHAR_POOL.filter((c) => {
      if (!c.genres.includes(tag)) return false;
      if (coreOnly && !c.core) return false;
      if (getNameGenRuntime().DISCOURAGED_GIVEN_CHARS.has(c.char)) return false;
      return true;
    });
    cache.set(tag, list);
  }
  return list;
}


function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0.5;
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

function stripTone(py: string): string {
  return py.replace(/[1-4]$/g, '');
}

function extractInitial(plain: string): string {
  if (/^(zh|ch|sh)/.test(plain)) return plain.slice(0, 2);
  if (/^[bpmfdtnlgkhjqxrzcsyw]/.test(plain)) return plain[0];
  return '';
}

function extractTone(py: string): 1 | 2 | 3 | 4 {
  const ch = py.slice(-1);
  if (ch === '1' || ch === '2' || ch === '3' || ch === '4') {
    return Number(ch) as 1 | 2 | 3 | 4;
  }
  return 1;
}

function getCharPinyinWithTone(char: string): string {
  const entry = getNameGenRuntime().CHAR_ENTRY_MAP.get(char);
  if (entry) return entry.py;
  const fromMap = getNameGenRuntime().CHAR_PINYIN_MAP.get(char);
  if (fromMap) return fromMap;
  return '';
}

function getNamePinyinTokens(name: string): string[] | null {
  if (!name) return null;
  const clean = name.trim();
  if (!/^[\u4e00-\u9fff]+$/.test(clean)) return null;

  const tokens: string[] = [];
  let idx = 0;
  // 优先匹配复姓读音
  if (clean.length >= 2) {
    const firstTwo = clean.slice(0, 2);
    const compound = getNameGenRuntime().SURNAME_MAP.get(firstTwo);
    if (compound && compound.compound) {
      tokens.push(...compound.pinyin);
      idx = 2;
    }
  }
  // 否则匹配单姓专用读音
  if (idx === 0) {
    const s = getNameGenRuntime().SURNAME_MAP.get(clean[0]);
    if (s) {
      tokens.push(...s.pinyin);
      idx = 1;
    }
  }
  for (let i = idx; i < clean.length; i += 1) {
    const py = getCharPinyinWithTone(clean[i]);
    if (!py) return null;
    tokens.push(py);
  }
  return tokens;
}

export function isFamousFullName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  return getNameGenRuntime().FAMOUS_FULL_NAME_BLACKLIST.has(trimmed);
}


function isBlacklistedPinyin(tokens: string[]): boolean {
  if (tokens.length === 0) return false;
  const plains = tokens.map(stripTone);
  const joined = plains.join('');
  if (getNameGenRuntime().BLACKLIST_EXACT_PINYIN.has(joined)) return true;

  // 对给定名部分（姓之后）与全名同时检查常见尴尬双音节子串
  for (const sub of getNameGenRuntime().BLACKLIST_SUBSTRINGS) {
    if (sub.length <= 2) {
      if (joined === sub) return true;
      continue;
    }
    if (joined.includes(sub)) return true;
  }

  for (const re of getNameGenRuntime().BLACKLIST_BAD_COMBOS) {
    if (re.test(joined)) return true;
  }

  // 特殊检查：史姓极易与真/香/珍/诗等组合出戏
  if (plains[0] === 'shi') {
    const tail = plains.slice(1).join('');
    if (
      /^(zhen|xiang|tiao|guan|gou|zhu|hou|tou|you|tian|dan|keng|pen|cao|si|bing|nang|fei)/.test(
        tail
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * 计算中文姓名的韵律分与避雷分（0..100）
 */
function scoreChineseProsody(
  tokens: string[],
  givenChars: string[]
): { score: number; blocked: boolean } {
  let aiCount = 0;
  let trendyCount = 0;
  for (const ch of givenChars) {
    const meta = getNameGenRuntime().CHAR_ENTRY_MAP.get(ch);
    if (!meta) continue;
    if (meta.aiCliche) aiCount += 1;
    if (meta.layer === 'trendy') trendyCount += 1;
  }

  // 严禁同一名字叠加两个 AI 味字，也禁止叠加两个流行网红字
  if (aiCount >= 2 || trendyCount >= 2) {
    return { score: 0, blocked: true };
  }

  let score = 74;
  if (aiCount === 1) score -= 12;
  if (trendyCount === 1) score -= 8;

  // 韵律平仄：1/2 为平(P)，3/4 为仄(Z)
  if (tokens.length >= 2) {
    const tones = tokens.map(extractTone);
    const pz = tones.map((t) => (t <= 2 ? 'P' : 'Z')).join('');
    const allSameTone = tones.every((t) => t === tones[0]);
    if (allSameTone) {
      score -= tones.length >= 3 ? 22 : 10;
    }
    if (tones.length === 3) {
      if (['PZP', 'ZPZ', 'PPZ', 'ZZP', 'PZZ', 'ZPP'].includes(pz)) {
        score += 12;
      } else if (pz === 'PPP' || pz === 'ZZZ') {
        score -= 10;
      }
    } else if (tones.length === 2) {
      if (pz === 'PZ' || pz === 'ZP') {
        score += 8;
      }
    }

    // 连续同声母拗口扣分
    const initials = tokens.map((t) => extractInitial(stripTone(t)));
    for (let i = 1; i < initials.length; i += 1) {
      if (initials[i] && initials[i] === initials[i - 1]) {
        score -= 9;
      }
    }
    // 连续同韵母（简单取结尾2字符近似）轻微扣分
    const finals = tokens.map((t) => {
      const p = stripTone(t);
      const ini = extractInitial(p);
      return p.slice(ini.length);
    });
    for (let i = 1; i < finals.length; i += 1) {
      if (finals[i] && finals[i] === finals[i - 1]) {
        score -= 6;
      }
    }
  }

  // 轻微奖励两字名/三字名中不叠字
  if (givenChars.length === 2 && givenChars[0] === givenChars[1]) {
    score -= 18;
  }

  return { score: Math.max(10, Math.min(100, score)), blocked: false };
}

function weightedPick<T>(items: T[], weights: number[]): T {
  let total = 0;
  for (let i = 0; i < weights.length; i += 1) {
    total += Math.max(0, weights[i]);
  }
  if (total <= 0) {
    return items[Math.floor(Math.random() * items.length)];
  }
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i += 1) {
    r -= Math.max(0, weights[i]);
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function randomPick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * 平滑三层外语/日系名权重曲线
 */
function foreignTierWeight(tier: 0 | 1 | 2, obs: number): number {
  if (tier === 0) {
    return Math.max(0.25, Math.pow(1 - obs, 1.5) * 12 + 0.3);
  }
  if (tier === 1) {
    const bell = Math.exp(-Math.pow((obs - 0.5) / 0.4, 2));
    return 0.7 + bell * 4.0;
  }
  return 0.06 + Math.pow(obs, 2.1) * 5.2;
}

/**
 * 中文名字用字权重（受 obscurity、genre、era、mood、layer、aiCliche 共同影响）
 */
function charWeight(
  entry: ChineseCharEntry,
  genre: ChineseGenreTag,
  era: NameEra,
  mood: NameMood,
  obs: number
): number {
  let w = 1.0;

  // 层级随 obscurity 平滑变化
  if (entry.layer === 'common') {
    w *= Math.max(0.28, 2.6 - obs * 1.9);
  } else if (entry.layer === 'literary') {
    const bell = Math.exp(-Math.pow((obs - 0.6) / 0.42, 2));
    w *= 0.45 + bell * 2.0 + obs * 0.5;
  } else if (entry.layer === 'rare') {
    w *= 0.04 + Math.pow(obs, 2.1) * 2.8;
  } else if (entry.layer === 'trendy') {
    // 网红字显式低权重
    w *= 0.16;
  }

  // AI 高频刻板字强限流
  if (entry.aiCliche) {
    w *= 0.22;
  }

  // 年代匹配（主要对 modern 生效）
  if (genre === 'modern' && era !== 'any') {
    if (entry.eras.includes(era as CharEra)) {
      w *= 2.8;
    } else {
      w *= 0.06;
    }
  }

  // 气质匹配
  if (mood !== 'any') {
    if (entry.moods.includes(mood as CharMood)) {
      w *= 3.0;
    } else {
      w *= 0.3;
    }
  }

  return w;
}

function resolveConcreteGender(gender: NameGender): 'male' | 'female' | 'neutral' {
  if (gender === 'male' || gender === 'female' || gender === 'neutral') return gender;
  const r = Math.random();
  if (r < 0.46) return 'male';
  if (r < 0.92) return 'female';
  return 'neutral';
}

function genderMatches(entryG: CharGender, target: 'male' | 'female' | 'neutral'): boolean {
  if (target === 'neutral') return entryG === 'n';
  if (target === 'male') return entryG === 'm' || entryG === 'n';
  return entryG === 'f' || entryG === 'n';
}

// ============================================================================
// 全书防撞脸索引
// ============================================================================

interface ExistingNameIndex {
  exactNames: Set<string>;
  plainPinyins: Set<string>;
  usedSurnames: Set<string>;
  usedTailChars: Set<string>;
}

function splitAliasTokens(alias: string): string[] {
  if (!alias) return [];
  return alias
    .split(/[/／、,，;；|\s·]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildExistingIndex(
  existingCharacters?: ReadonlyArray<Pick<Character, 'name' | 'alias'>>
): ExistingNameIndex {
  const exactNames = new Set<string>();
  const plainPinyins = new Set<string>();
  const usedSurnames = new Set<string>();
  const usedTailChars = new Set<string>();

  if (!existingCharacters) {
    return { exactNames, plainPinyins, usedSurnames, usedTailChars };
  }

  for (const ch of existingCharacters) {
    const rawName = (ch.name ?? '').trim();
    if (rawName) {
      exactNames.add(rawName.toLowerCase());
      const py = getNamePinyinTokens(rawName);
      if (py) {
        plainPinyins.add(py.map(stripTone).join(''));
      }
      const sn = extractSurnameForSibling(rawName);
      if (sn) usedSurnames.add(sn);
      if (/^[\u4e00-\u9fff]+$/.test(rawName) && rawName.length >= 2) {
        usedTailChars.add(rawName[rawName.length - 1]);
      }
    }
    for (const token of splitAliasTokens(ch.alias ?? '')) {
      exactNames.add(token.toLowerCase());
      const py = getNamePinyinTokens(token);
      if (py) {
        plainPinyins.add(py.map(stripTone).join(''));
      }
    }
  }

  return { exactNames, plainPinyins, usedSurnames, usedTailChars };
}

// ============================================================================
// 各题材候选生成子模块
// ============================================================================

interface RawCandidate {
  name: string;
  alias?: string;
  genre: NameGenreId;
  secondaryGenre?: NameGenreId;
  gender: 'male' | 'female' | 'neutral';
  pinyin?: string;
  note?: string;
  score: number;
  surname?: string;
  tailChar?: string;
  plainPinyin?: string;
  givenChars?: string[];
  isCustom?: boolean;
}

/**
 * 归一化四层姓氏目标概率（按 tier 整体占比精确控制，不受 tier 2 数量庞大影响）
 */
function surnameTierProbability(
  genre: NameGenreId,
  obs: number,
  compoundOnly: boolean
): Record<0 | 1 | 2 | 3, number> {
  if (compoundOnly) {
    return { 0: 0, 1: 0, 2: 0, 3: 1 };
  }
  if (genre === 'modern') {
    // 寻常(obs<=0.3): t0≈75-88%, t1≈12-24%, t2<=2.5%, t3=0%
    // 平衡(obs=0.5): t0≈60%, t1≈30%, t2≈9.5%, t3≈0.5%
    // 雅致(obs=0.9): t0≈28%, t1≈30%, t2≈36%, t3≈6%
    if (obs <= 0.3) {
      const t0 = 0.88 - obs * 0.50;
      const t1 = 0.12 + obs * 0.40;
      const t2 = Math.pow(obs / 0.3, 2) * 0.025;
      return { 0: t0, 1: t1, 2: t2, 3: 0 };
    }
    const t0 = Math.max(0.18, 0.88 - obs * 0.62);
    const t1 = 0.11 + Math.exp(-Math.pow((obs - 0.52) / 0.36, 2)) * 0.22 + obs * 0.08;
    const t2 = Math.pow(obs, 1.9) * 0.44;
    const t3 = obs < 0.6 ? 0.004 : Math.pow((obs - 0.55) / 0.45, 1.6) * 0.07;
    return { 0: t0, 1: t1, 2: t2, 3: t3 };
  }
  if (genre === 'republic') {
    const t0 = Math.max(0.22, 0.82 - obs * 0.52);
    const t1 = 0.16 + Math.exp(-Math.pow((obs - 0.5) / 0.38, 2)) * 0.22;
    const t2 = obs <= 0.3 ? 0.015 : 0.02 + Math.pow(obs, 1.8) * 0.30;
    const t3 = obs < 0.55 ? 0 : Math.pow((obs - 0.45) / 0.55, 1.6) * 0.08;
    return { 0: t0, 1: t1, 2: t2, 3: t3 };
  }
  if (genre === 'folk') {
    return {
      0: Math.max(0.50, 0.86 - obs * 0.32),
      1: 0.13 + obs * 0.18,
      2: obs <= 0.3 ? 0.005 : 0.01 + Math.pow(obs, 2.0) * 0.10,
      3: 0,
    };
  }
  // wuxia 及其他中文题材
  const t0 = Math.max(0.16, 0.78 - obs * 0.60);
  const t1 = 0.18 + Math.exp(-Math.pow((obs - 0.48) / 0.36, 2)) * 0.24;
  const t2 = obs <= 0.3 ? 0.02 : 0.03 + Math.pow(obs, 1.75) * 0.38;
  const t3 = obs < 0.35 ? 0 : Math.pow((obs - 0.25) / 0.75, 1.7) * 0.22;
  return { 0: t0, 1: t1, 2: t2, 3: t3 };
}

function pickChineseSurname(
  genre: NameGenreId,
  obs: number,
  lengthMode: NameLengthMode,
  fixedSurname: string,
  existing: ExistingNameIndex,
  batchSurnames: Set<string>
): SurnameEntry {
  const trimmed = fixedSurname.trim();
  if (trimmed) {
    const known = getNameGenRuntime().SURNAME_MAP.get(trimmed);
    if (known) return known;
    const pyTokens = Array.from(trimmed).map((ch) => getCharPinyinWithTone(ch) || 'yi1');
    return {
      text: trimmed,
      pinyin: pyTokens,
      plainPinyin: pyTokens.map(stripTone).join(''),
      tier: 1,
      compound: trimmed.length >= 2,
    };
  }

  const compoundOnly =
    lengthMode === 'compound' &&
    (genre === 'wuxia' || genre === 'republic' || genre === 'modern' || genre === 'folk');

  const pool = compoundOnly
    ? getNameGenRuntime().COMPOUND_SURNAME_LIST
    : genre === 'modern'
      ? getNameGenRuntime().SURNAMES.filter((s) => s.tier <= 1 || (s.tier === 2 && getNameGenRuntime().MODERN_ELEGANT_SURNAME_SET.has(s.text)) || (s.compound && obs >= 0.6))
      : genre === 'folk'
        ? getNameGenRuntime().SURNAMES.filter((s) => s.tier <= 1 || (s.tier === 2 && getNameGenRuntime().MODERN_ELEGANT_SURNAME_SET.has(s.text)))
        : obs <= 0.6
          ? getNameGenRuntime().SURNAMES.filter((s) => s.tier <= 1 || (s.tier === 2 && getNameGenRuntime().MODERN_ELEGANT_SURNAME_SET.has(s.text)) || (s.compound && obs >= 0.35))
          : getNameGenRuntime().SURNAMES;

  const tierProbs = surnameTierProbability(genre, obs, compoundOnly);
  const poolTierCounts: Record<0 | 1 | 2 | 3, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
  for (const s of pool) poolTierCounts[s.tier] += 1;

  const weights = pool.map((s) => {
    const denom = Math.max(1, poolTierCounts[s.tier]);
    let w = tierProbs[s.tier] / denom;
    if (s.compound && getNameGenRuntime().ELEGANT_COMPOUND_SURNAMES.has(s.text)) {
      w *= 4.5;
    } else if (s.compound && obs < 0.85) {
      w *= 0.22;
    }
    if (genre === 'folk' && getNameGenRuntime().FOLK_SURNAME_SET.has(s.text)) {
      w *= 3.0;
    }
    if (genre === 'republic') {
      if (getNameGenRuntime().REPUBLIC_SURNAME_SET.has(s.text)) w *= 3.8;
      else if (s.tier === 2) w *= 0.3;
    }
    if (existing.usedSurnames.has(s.text)) w *= 0.25;
    if (batchSurnames.has(s.text)) w *= 0.05;
    return w;
  });

  return weightedPick(pool, weights);
}

function pickAliasForMood(pool: StyledPhraseEntry[], mood: NameMood): string {
  if (mood === 'any') return randomPick(pool).text;
  const matched = pool.filter((p) => p.mood === mood);
  if (matched.length > 0 && Math.random() < 0.78) {
    return randomPick(matched).text;
  }
  return randomPick(pool).text;
}

function generateCyberCallsign(): string {
  const { CYBER_MODIFIERS, CYBER_CORES, CYBER_SERIAL_PREFIXES } = getNameGenRuntime();
  const mode = Math.random();
  if (mode < 0.72) {
    return `${randomPick(CYBER_MODIFIERS)}${randomPick(CYBER_CORES)}`;
  }
  if (mode < 0.88) {
    const prefix = randomPick(CYBER_SERIAL_PREFIXES);
    const num = String(Math.floor(Math.random() * 99) + 1).padStart(2, '0');
    return `${prefix}-${num}`;
  }
  return `${randomPick(CYBER_CORES)}-${Math.floor(Math.random() * 9) + 1}`;
}

function generateFolkNickname(surnameText: string): string {
  const { FOLK_NICKNAMES, FOLK_OCCUPATION_PREFIXES, FOLK_EPITHET_SUFFIXES } = getNameGenRuntime();
  const mode = Math.random();
  if (mode < 0.45) {
    return randomPick(FOLK_NICKNAMES);
  }
  if (mode < 0.78 && surnameText.length === 1) {
    return `${randomPick(FOLK_OCCUPATION_PREFIXES)}${surnameText}`;
  }
  return `${randomPick(FOLK_OCCUPATION_PREFIXES)}${randomPick(FOLK_EPITHET_SUFFIXES)}`;
}

function pickForeignName(
  surnames: ForeignNameEntry[],
  givenList: ForeignNameEntry[],
  gender: 'male' | 'female' | 'neutral',
  obs: number,
  lengthMode: NameLengthMode,
  fixedSurname: string,
  includeAlias: boolean,
  genre: NameGenreId,
  existing: ExistingNameIndex,
  batchSurnames: Set<string>,
  titlePool?: StyledPhraseEntry[],
  mood: NameMood = 'any'
): RawCandidate {
  let gPool = givenList.filter((item) => {
    const ig = item.g ?? 'n';
    return genderMatches(ig, gender);
  });
  if (gPool.length === 0) gPool = givenList;

  const gWeights = gPool.map((item) => {
    let w = foreignTierWeight(item.tier, obs);
    // 优先 2–4 字短译名
    if (item.zh.length <= 4) w *= 1.45;
    if (item.zh.length >= 6) w *= 0.45;
    return w;
  });
  const given = weightedPick(gPool, gWeights);

  const shortOnly = lengthMode === 'short';
  const trimmedFixed = fixedSurname.trim();

  if (shortOnly && !trimmedFixed) {
    const alias = includeAlias
      ? titlePool && Math.random() < 0.55
        ? `${pickAliasForMood(titlePool, mood)} · ${given.en}`
        : given.en
      : undefined;
    return {
      name: given.zh,
      alias,
      genre,
      gender,
      note: includeAlias ? '英文原名' : undefined,
      score: 82 + Math.floor(Math.random() * 14),
      tailChar: given.zh[given.zh.length - 1],
    };
  }

  let surname: ForeignNameEntry;
  if (trimmedFixed) {
    surname = surnames.find((s) => s.zh === trimmedFixed || s.en.toLowerCase() === trimmedFixed.toLowerCase()) ?? {
      en: trimmedFixed,
      zh: trimmedFixed,
      tier: 1,
    };
  } else {
    const sWeights = surnames.map((item) => {
      let w = foreignTierWeight(item.tier, obs);
      if (item.zh.length <= 4) w *= 1.35;
      if (existing.usedSurnames.has(item.zh)) w *= 0.25;
      if (batchSurnames.has(item.zh)) w *= 0.08;
      return w;
    });
    surname = weightedPick(surnames, sWeights);
  }

  const fullZh = `${given.zh}·${surname.zh}`;
  const fullEn = `${given.en} ${surname.en}`;
  const alias = includeAlias
    ? titlePool && genre === 'cthulhu'
      ? pickAliasForMood(titlePool, mood)
      : fullEn
    : undefined;

  return {
    name: fullZh,
    alias,
    genre,
    gender,
    note: genre === 'cthulhu' && titlePool && includeAlias ? '头衔' : includeAlias ? '英文原名' : undefined,
    score: 80 + Math.floor(Math.random() * 16),
    surname: surname.zh,
    tailChar: surname.zh[surname.zh.length - 1],
  };
}

function pickJapaneseName(
  gender: 'male' | 'female' | 'neutral',
  obs: number,
  lengthMode: NameLengthMode,
  fixedSurname: string,
  includeAlias: boolean,
  existing: ExistingNameIndex,
  batchSurnames: Set<string>
): RawCandidate {
  let gPool = getNameGenRuntime().JAPANESE_GIVEN.filter((item) => genderMatches(item.g ?? 'n', gender));
  if (gPool.length === 0) gPool = getNameGenRuntime().JAPANESE_GIVEN;
  const gWeights = gPool.map((item) => foreignTierWeight(item.tier, obs));
  const given = weightedPick(gPool, gWeights);

  const trimmedFixed = fixedSurname.trim();
  if (lengthMode === 'short' && !trimmedFixed) {
    return {
      name: given.zh,
      alias: includeAlias ? given.romaji : undefined,
      genre: 'japanese',
      gender,
      note: includeAlias ? '罗马音' : undefined,
      score: 82 + Math.floor(Math.random() * 14),
      tailChar: given.zh[given.zh.length - 1],
    };
  }

  let surname: JapaneseNameEntry;
  if (trimmedFixed) {
    surname = getNameGenRuntime().JAPANESE_SURNAMES.find((s) => s.zh === trimmedFixed) ?? {
      zh: trimmedFixed,
      romaji: '',
      tier: 1,
    };
  } else {
    const sWeights = getNameGenRuntime().JAPANESE_SURNAMES.map((item) => {
      let w = foreignTierWeight(item.tier, obs);
      if (existing.usedSurnames.has(item.zh)) w *= 0.25;
      if (batchSurnames.has(item.zh)) w *= 0.08;
      return w;
    });
    surname = weightedPick(getNameGenRuntime().JAPANESE_SURNAMES, sWeights);
  }

  const fullZh = `${surname.zh}${given.zh}`;
  const alias = includeAlias
    ? [surname.romaji, given.romaji].filter(Boolean).join(' ')
    : undefined;

  return {
    name: fullZh,
    alias,
    genre: 'japanese',
    gender,
    note: includeAlias ? '罗马音' : undefined,
    score: 82 + Math.floor(Math.random() * 15),
    surname: surname.zh,
    tailChar: given.zh[given.zh.length - 1],
  };
}

function generateChineseGivenChars(
  genreTag: ChineseGenreTag,
  gender: 'male' | 'female' | 'neutral',
  era: NameEra,
  mood: NameMood,
  obs: number,
  targetLen: 1 | 2,
  surnameText: string,
  fixedGivenChar: string,
  fixedGivenPos: FixedGivenPos,
  existing: ExistingNameIndex,
  batchTailChars: Set<string>,
  batchMidChars: Set<string>
): string[] | null {
  const locked = fixedGivenChar.trim();
  const lockedChar = locked ? locked[0] : '';

  // 为单个名字挑选统一的年代/气质，杜绝“爷孙字拼盘”或“文武错乱”
  const effectiveEra: NameEra =
    genreTag === 'modern' && era === 'any'
      ? (() => {
          const r = Math.random();
          if (r < 0.55) return 'youth';
          if (r < 0.88) return 'adult';
          return 'elder';
        })()
      : era;
  const effectiveMood: NameMood =
    genreTag === 'wuxia' && mood === 'any'
      ? (() => {
          const r = Math.random();
          if (r < 0.22) return 'everyday';
          if (r < 0.54) return 'scholar';
          if (r < 0.78) return 'aloof';
          if (r < 0.91) return 'sharp';
          return 'eerie';
        })()
      : mood;

  const activePool = getCuratedCharsForSelection(
    genreTag,
    effectiveEra,
    gender,
    effectiveMood,
    surnameText
  );

  const pickOne = (
    pos: '1' | '2',
    otherChar: string | null,
    isTail: boolean
  ): ChineseCharEntry | null => {
    const otherMeta = otherChar ? getNameGenRuntime().CHAR_ENTRY_MAP.get(otherChar) : undefined;
    const otherIsAi = Boolean(otherMeta?.aiCliche);
    const otherIsTrendy = otherMeta?.layer === 'trendy';

    const candidates: ChineseCharEntry[] = [];
    const weights: number[] = [];

    const genreExcluded = getNameGenRuntime().GENRE_EXCLUDED_GIVEN_CHARS[genreTag];
    for (const c of activePool) {
      if (otherChar && c.char === otherChar) continue;
      if (c.pos !== 'b' && c.pos !== pos) continue;
      if (genreExcluded?.has(c.char)) continue;
      // 硬禁止：双 aiCliche 字叠加、双 trendy 字叠加
      if (otherIsAi && c.aiCliche) continue;
      if (otherIsTrendy && c.layer === 'trendy') continue;

      let w = charWeight(c, genreTag, effectiveEra, effectiveMood, obs);
      if (isTail && existing.usedTailChars.has(c.char)) w *= 0.25;
      if (isTail && batchTailChars.has(c.char)) w *= 0.12;
      if (!isTail && batchMidChars.has(c.char)) w *= 0.18;

      if (w > 0) {
        candidates.push(c);
        weights.push(w);
      }
    }

    if (candidates.length === 0) return null;
    return weightedPick(candidates, weights);
  };

  if (targetLen === 1) {
    if (lockedChar) {
      return [lockedChar];
    }
    const ch = pickOne('2', null, true);
    return ch ? [ch.char] : null;
  }

  // targetLen === 2
  if (lockedChar) {
    if (fixedGivenPos === 'first') {
      const second = pickOne('2', lockedChar, true);
      return second ? [lockedChar, second.char] : null;
    }
    if (fixedGivenPos === 'last') {
      const first = pickOne('1', lockedChar, false);
      return first ? [first.char, lockedChar] : null;
    }
    // any: 随机放首位或末位
    if (Math.random() < 0.5) {
      const second = pickOne('2', lockedChar, true);
      return second ? [lockedChar, second.char] : null;
    }
    const first = pickOne('1', lockedChar, false);
    return first ? [first.char, lockedChar] : null;
  }

  const first = pickOne('1', null, false);
  if (!first) return null;
  const second = pickOne('2', first.char, true);
  if (!second) return null;
  return [first.char, second.char];
}

function resolveGivenLen(
  genre: NameGenreId,
  lengthMode: NameLengthMode,
  fixedGivenChar: string,
  fixedGivenPos: FixedGivenPos,
  obs: number
): 1 | 2 {
  const hasLocked = fixedGivenChar.trim().length > 0;
  if (lengthMode === 'short') {
    if (hasLocked && fixedGivenPos !== 'any') return 2;
    return 1;
  }
  if (lengthMode === 'full' || lengthMode === 'compound') return 2;
  // auto
  if (genre === 'modern') {
    return Math.random() < 0.8 ? 2 : 1;
  }
  if (genre === 'wuxia' || genre === 'republic') {
    const singleProb = 0.25 + obs * 0.15;
    return Math.random() < singleProb ? 1 : 2;
  }
  if (genre === 'cyber') {
    return Math.random() < 0.55 ? 1 : 2;
  }
  return Math.random() < 0.72 ? 2 : 1;
}

function generateSingleByGenre(
  genre: NameGenreId,
  options: NameGeneratorOptions,
  obs: number,
  existing: ExistingNameIndex,
  batchSurnames: Set<string>,
  batchTailChars: Set<string>,
  batchMidChars: Set<string>,
  overrideSurname?: SurnameEntry,
  secondaryGenre?: NameGenreId
): RawCandidate | null {
  const gender = resolveConcreteGender(options.gender);
  const { mood, era, lengthMode, includeAlias, fixedSurname, fixedGivenChar, fixedGivenPos } =
    options;

  // ---- 西幻 / 欧式 ----
  if (genre === 'western') {
    return pickForeignName(
      getNameGenRuntime().WESTERN_SURNAMES,
      getNameGenRuntime().WESTERN_GIVEN,
      gender,
      obs,
      lengthMode,
      overrideSurname ? overrideSurname.text : fixedSurname,
      includeAlias,
      'western',
      existing,
      batchSurnames
    );
  }

  // ---- 克苏鲁 / 维多利亚 ----
  if (genre === 'cthulhu') {
    return pickForeignName(
      getNameGenRuntime().CTHULHU_SURNAMES,
      getNameGenRuntime().CTHULHU_GIVEN,
      gender,
      obs,
      lengthMode,
      overrideSurname ? overrideSurname.text : fixedSurname,
      includeAlias,
      'cthulhu',
      existing,
      batchSurnames,
      getNameGenRuntime().CTHULHU_TITLES,
      mood
    );
  }

  // ---- 日系 / 轻小说 ----
  if (genre === 'japanese') {
    return pickJapaneseName(
      gender,
      obs,
      lengthMode,
      overrideSurname ? overrideSurname.text : fixedSurname,
      includeAlias,
      existing,
      batchSurnames
    );
  }

  // ---- 赛博 / 科幻 / 末世 ----
  if (genre === 'cyber') {
    const trimmedFixed = overrideSurname ? overrideSurname.text : fixedSurname.trim();
    const sText =
      trimmedFixed ||
      randomPick(
        getNameGenRuntime().CYBER_SURNAMES.filter((s) => !batchSurnames.has(s) || Math.random() < 0.25)
      );
    const { CYBER_GIVEN_M, CYBER_GIVEN_F } = getNameGenRuntime();
    const givenPool =
      gender === 'male'
        ? CYBER_GIVEN_M
        : gender === 'female'
          ? CYBER_GIVEN_F
          : [...CYBER_GIVEN_M, ...CYBER_GIVEN_F];
    const locked = fixedGivenChar.trim();
    const lockedChar = locked ? locked[0] : '';
    const givenLen = resolveGivenLen('cyber', lengthMode, fixedGivenChar, fixedGivenPos, obs);
    let given = '';
    if (givenLen === 1) {
      given = lockedChar || randomPick(givenPool);
    } else if (lockedChar) {
      const other = randomPick(givenPool.filter((ch) => ch !== lockedChar));
      given =
        fixedGivenPos === 'first'
          ? `${lockedChar}${other}`
          : fixedGivenPos === 'last'
            ? `${other}${lockedChar}`
            : Math.random() < 0.5
              ? `${lockedChar}${other}`
              : `${other}${lockedChar}`;
    } else {
      const a = randomPick(givenPool);
      const b = randomPick(givenPool.filter((ch) => ch !== a));
      given = `${a}${b}`;
    }
    const name = `${sText}${given}`;
    if (isFamousFullName(name)) return null;
    const pyTokens = getNamePinyinTokens(name);
    if (pyTokens && isBlacklistedPinyin(pyTokens)) return null;
    const alias = includeAlias ? generateCyberCallsign() : undefined;
    return {
      name,
      alias,
      genre: 'cyber',
      secondaryGenre,
      gender,
      pinyin: pyTokens ? pyTokens.join(' ') : undefined,
      plainPinyin: pyTokens ? pyTokens.map(stripTone).join('') : undefined,
      note: includeAlias ? '代号' : secondaryGenre ? '跨界拼接' : undefined,
      score: 82 + Math.floor(Math.random() * 14),
      surname: sText,
      tailChar: name[name.length - 1],
    };
  }

  // ---- 架空 / 轻异域 · 伪中式 ----
  if (genre === 'pseudo_east') {
    const trimmedFixed = overrideSurname ? overrideSurname.text : fixedSurname.trim();
    const locked = fixedGivenChar.trim();
    const lockedChar = locked ? locked[0] : '';

    let name = '';
    let surnameOut: string | undefined;

    if (!trimmedFixed && !lockedChar && lengthMode !== 'full' && Math.random() < 0.62) {
      // 优先从手工打磨的短名池抽取
      const matched = getNameGenRuntime().PSEUDO_EAST_CURATED.filter((item) => {
        if (!genderMatches(item.g, gender)) return false;
        if (mood !== 'any' && item.mood !== mood) return Math.random() < 0.25;
        return true;
      });
      const picked = randomPick(matched.length > 0 ? matched : getNameGenRuntime().PSEUDO_EAST_CURATED);
      name = picked.text;
    } else {
      const {
        PSEUDO_EAST_PREFIX_F,
        PSEUDO_EAST_PREFIX_M,
        PSEUDO_EAST_SUFFIX_F,
        PSEUDO_EAST_SUFFIX_M,
      } = getNameGenRuntime();
      const pPool =
        gender === 'female'
          ? PSEUDO_EAST_PREFIX_F
          : gender === 'male'
            ? PSEUDO_EAST_PREFIX_M
            : [...PSEUDO_EAST_PREFIX_M, ...PSEUDO_EAST_PREFIX_F];
      const sPool =
        gender === 'female'
          ? PSEUDO_EAST_SUFFIX_F
          : gender === 'male'
            ? PSEUDO_EAST_SUFFIX_M
            : [...PSEUDO_EAST_SUFFIX_M, ...PSEUDO_EAST_SUFFIX_F];

      let g1 = randomPick(pPool);
      let g2 = randomPick(sPool.filter((ch) => ch !== g1));
      if (lockedChar) {
        if (fixedGivenPos === 'first') {
          g1 = lockedChar;
          g2 = randomPick(sPool.filter((ch) => ch !== g1));
        } else if (fixedGivenPos === 'last') {
          g2 = lockedChar;
          g1 = randomPick(pPool.filter((ch) => ch !== g2));
        } else if (Math.random() < 0.5) {
          g1 = lockedChar;
        } else {
          g2 = lockedChar;
        }
      }

      if (trimmedFixed) {
        surnameOut = trimmedFixed;
        name = lengthMode === 'short' && !lockedChar ? `${trimmedFixed}${g1}` : `${trimmedFixed}${g1}${g2}`;
      } else if (lengthMode === 'full' || (Math.random() < 0.35 && lengthMode === 'auto')) {
        surnameOut = randomPick(getNameGenRuntime().PSEUDO_EAST_SURNAMES.filter((s) => s !== g1 && s !== g2));
        name = `${surnameOut}${g1}${g2}`;
      } else {
        name = `${g1}${g2}`;
      }
    }

    if (isFamousFullName(name)) return null;
    const pyTokens = getNamePinyinTokens(name);
    if (pyTokens && isBlacklistedPinyin(pyTokens)) return null;
    const givenChars = Array.from(surnameOut ? name.slice(surnameOut.length) : name);
    const prosody = pyTokens ? scoreChineseProsody(pyTokens, givenChars) : { score: 80, blocked: false };
    if (prosody.blocked) return null;

    return {
      name,
      alias: includeAlias ? randomPick(getNameGenRuntime().PSEUDO_EAST_ALIASES) : undefined,
      genre: 'pseudo_east',
      secondaryGenre,
      gender,
      pinyin: pyTokens ? pyTokens.join(' ') : undefined,
      plainPinyin: pyTokens ? pyTokens.map(stripTone).join('') : undefined,
      note: secondaryGenre ? '跨界拼接' : includeAlias ? '异称' : undefined,
      score: prosody.score,
      surname: surnameOut,
      tailChar: name[name.length - 1],
      givenChars,
    };
  }

  // ---- 民俗 / 江湖 ----
  if (genre === 'folk') {
    const surnameEntry =
      overrideSurname ??
      pickChineseSurname('folk', obs, lengthMode, fixedSurname, existing, batchSurnames);
    const locked = fixedGivenChar.trim();
    let given = '';
    if (!locked && lengthMode !== 'short' && Math.random() < 0.58) {
      const { FOLK_GIVEN_F, FOLK_GIVEN_M } = getNameGenRuntime();
      const pool =
        gender === 'female'
          ? FOLK_GIVEN_F
          : gender === 'male'
            ? FOLK_GIVEN_M
            : [...FOLK_GIVEN_M, ...FOLK_GIVEN_F];
      given = randomPick(pool);
    } else {
      const gLen = resolveGivenLen('folk', lengthMode, fixedGivenChar, fixedGivenPos, obs);
      const chars = generateChineseGivenChars(
        'folk',
        gender,
        era,
        mood,
        obs,
        gLen,
        surnameEntry.text,
        fixedGivenChar,
        fixedGivenPos,
        existing,
        batchTailChars,
        batchMidChars
      );
      if (!chars) return null;
      given = chars.join('');
    }
    const name = `${surnameEntry.text}${given}`;
    if (isFamousFullName(name)) return null;
    const pyTokens = getNamePinyinTokens(name);
    if (pyTokens && isBlacklistedPinyin(pyTokens)) return null;
    const givenChars = Array.from(given);
    const prosody = pyTokens ? scoreChineseProsody(pyTokens, givenChars) : { score: 78, blocked: false };
    if (prosody.blocked) return null;

    return {
      name,
      alias: includeAlias ? generateFolkNickname(surnameEntry.text) : undefined,
      genre: 'folk',
      secondaryGenre,
      gender,
      pinyin: pyTokens ? pyTokens.join(' ') : undefined,
      plainPinyin: pyTokens ? pyTokens.map(stripTone).join('') : undefined,
      note: includeAlias ? '绰号' : secondaryGenre ? '跨界拼接' : undefined,
      score: prosody.score,
      surname: surnameEntry.text,
      tailChar: name[name.length - 1],
      givenChars,
    };
  }

  // ---- 三大中文主池：modern / wuxia / republic ----
  const chineseGenre: ChineseGenreTag =
    genre === 'wuxia' ? 'wuxia' : genre === 'republic' ? 'republic' : 'modern';

  const surnameEntry =
    overrideSurname ??
    pickChineseSurname(genre, obs, lengthMode, fixedSurname, existing, batchSurnames);
  const gLen = resolveGivenLen(genre, lengthMode, fixedGivenChar, fixedGivenPos, obs);
  const hasLockedGiven = fixedGivenChar.trim().length > 0;

  let givenChars: string[] | null = null;
  // 现代长辈优先使用真实年代感双字组合；古风适度混入手工典雅名提升出处感
  if (!hasLockedGiven && gLen === 2 && genre === 'modern' && era === 'elder' && Math.random() < 0.68) {
    const { MODERN_ELDER_GIVEN_F, MODERN_ELDER_GIVEN_M } = getNameGenRuntime();
    const pool =
      gender === 'female'
        ? MODERN_ELDER_GIVEN_F
        : gender === 'male'
          ? MODERN_ELDER_GIVEN_M
          : [...MODERN_ELDER_GIVEN_M, ...MODERN_ELDER_GIVEN_F];
    const picked = randomPick(pool);
    givenChars = Array.from(picked);
  } else if (
    !hasLockedGiven &&
    gLen === 2 &&
    genre === 'wuxia' &&
    (mood === 'any' || mood === 'scholar' || mood === 'aloof') &&
    Math.random() < 0.38
  ) {
    const { WUXIA_CURATED_GIVEN_F, WUXIA_CURATED_GIVEN_M } = getNameGenRuntime();
    const pool =
      gender === 'female'
        ? WUXIA_CURATED_GIVEN_F
        : gender === 'male'
          ? WUXIA_CURATED_GIVEN_M
          : [...WUXIA_CURATED_GIVEN_M, ...WUXIA_CURATED_GIVEN_F];
    const picked = randomPick(pool);
    givenChars = Array.from(picked);
  }

  if (!givenChars) {
    givenChars = generateChineseGivenChars(
      chineseGenre,
      gender,
      era,
      mood,
      obs,
      gLen,
      surnameEntry.text,
      fixedGivenChar,
      fixedGivenPos,
      existing,
      batchTailChars,
      batchMidChars
    );
  }
  if (!givenChars) return null;

  const given = givenChars.join('');
  const name = `${surnameEntry.text}${given}`;
  if (isFamousFullName(name)) return null;
  const pyTokens = getNamePinyinTokens(name);
  if (!pyTokens) return null;
  if (isBlacklistedPinyin(pyTokens)) return null;

  const prosody = scoreChineseProsody(pyTokens, givenChars);
  if (prosody.blocked) return null;

  let alias: string | undefined;
  let note: string | undefined;
  if (surnameEntry.compound) note = '复姓';
  if (secondaryGenre) note = note ? `${note}·跨界拼接` : '跨界拼接';

  if (includeAlias) {
    if (genre === 'wuxia') {
      alias = pickAliasForMood(getNameGenRuntime().WUXIA_COURTESY_NAMES, mood);
    } else if (genre === 'republic') {
      alias = pickAliasForMood(getNameGenRuntime().REPUBLIC_ALIASES, mood);
    } else if (options.genres.includes('cyber')) {
      // 现代 + 赛博融合时，别名优先使用赛博代号/编号，避免出现违和英文名
      alias = generateCyberCallsign();
    } else {
      // modern: 自然英文名或小名
      const hasEuro = options.genres.includes('western') || options.genres.includes('cthulhu');
      const westernPool = getNameGenRuntime().WESTERN_GIVEN.filter((w) =>
        genderMatches(w.g ?? 'n', gender) && w.tier === 0
      );
      if (hasEuro && westernPool.length > 0) {
        alias = randomPick(westernPool).en;
      } else if (westernPool.length > 0 && Math.random() < 0.4) {
        alias = randomPick(westernPool).en;
      } else {
        alias = `阿${givenChars[givenChars.length - 1]}`;
      }
    }
  }

  return {
    name,
    alias,
    genre,
    secondaryGenre,
    gender,
    pinyin: pyTokens.join(' '),
    plainPinyin: pyTokens.map(stripTone).join(''),
    note,
    score: prosody.score,
    surname: surnameEntry.text,
    tailChar: givenChars[givenChars.length - 1],
    givenChars,
  };
}

/**
 * 跨题材拼接（A 姓 + B 名）
 */
function generateSplicedCandidate(
  primary: NameGenreId,
  secondary: NameGenreId,
  options: NameGeneratorOptions,
  obs: number,
  existing: ExistingNameIndex,
  batchSurnames: Set<string>,
  batchTailChars: Set<string>,
  batchMidChars: Set<string>
): RawCandidate | null {
  const gender = resolveConcreteGender(options.gender);
  const { fixedSurname, fixedGivenChar, fixedGivenPos, mood, includeAlias } = options;

  // 若 A 为外语或日系，B 为中文/异域/赛博等，按各自惯例优雅拼接
  if (primary === 'western' || primary === 'cthulhu') {
    const sPool = primary === 'cthulhu' ? getNameGenRuntime().CTHULHU_SURNAMES : getNameGenRuntime().WESTERN_SURNAMES;
    const sText = fixedSurname.trim() || weightedPick(sPool, sPool.map((s) => foreignTierWeight(s.tier, obs))).zh;
    const fakeEntry: SurnameEntry = {
      text: sText,
      pinyin: [],
      plainPinyin: '',
      tier: 1,
      compound: sText.length >= 2,
    };
    const cand = generateSingleByGenre(
      secondary,
      { ...options, fixedSurname: sText, lengthMode: 'full' },
      obs,
      existing,
      batchSurnames,
      batchTailChars,
      batchMidChars,
      secondary === 'western' || secondary === 'cthulhu' || secondary === 'japanese' ? undefined : fakeEntry,
      secondary
    );
    if (!cand) return null;
    if (CHINESE_BASE_GENRES.has(secondary) || secondary === 'cyber') {
      const gPart = cand.name.slice(sText.length);
      return {
        ...cand,
        name: `${gPart}·${sText}`,
        genre: primary,
        secondaryGenre: secondary,
        note: '跨界拼接',
      };
    }
    return {
      ...cand,
      genre: primary,
      secondaryGenre: secondary,
      note: '跨界拼接',
    };
  }

  if (primary === 'japanese') {
    const sEntry = fixedSurname.trim()
      ? { zh: fixedSurname.trim(), romaji: '', tier: 1 as const }
      : weightedPick(getNameGenRuntime().JAPANESE_SURNAMES, getNameGenRuntime().JAPANESE_SURNAMES.map((s) => foreignTierWeight(s.tier, obs)));
    const fakeEntry: SurnameEntry = {
      text: sEntry.zh,
      pinyin: [],
      plainPinyin: '',
      tier: 1,
      compound: sEntry.zh.length >= 2,
    };
    const bCand = generateSingleByGenre(
      secondary,
      { ...options, fixedSurname: sEntry.zh, lengthMode: secondary === 'pseudo_east' ? 'full' : options.lengthMode },
      obs,
      existing,
      batchSurnames,
      batchTailChars,
      batchMidChars,
      secondary === 'western' || secondary === 'cthulhu' || secondary === 'japanese' ? undefined : fakeEntry,
      secondary
    );
    if (!bCand) return null;
    if (secondary === 'western' || secondary === 'cthulhu') {
      const givenPart = bCand.name.split('·')[0];
      return {
        ...bCand,
        name: `${sEntry.zh}·${givenPart}`,
        genre: 'japanese',
        secondaryGenre: secondary,
        surname: sEntry.zh,
        note: '跨界拼接',
      };
    }
    return {
      ...bCand,
      genre: 'japanese',
      secondaryGenre: secondary,
      surname: sEntry.zh,
      note: '跨界拼接',
    };
  }

  // 主题材为中式/架空/赛博/民俗 -> 取主题材姓氏 + 副题材名字
  const surnameEntry = pickChineseSurname(
    primary,
    obs,
    options.lengthMode,
    fixedSurname,
    existing,
    batchSurnames
  );

  if (secondary === 'western' || secondary === 'cthulhu') {
    const gPool = (secondary === 'cthulhu' ? getNameGenRuntime().CTHULHU_GIVEN : getNameGenRuntime().WESTERN_GIVEN).filter((g) =>
      genderMatches(g.g ?? 'n', gender)
    );
    const given = weightedPick(gPool, gPool.map((g) => foreignTierWeight(g.tier, obs)));
    const alias =
      includeAlias && secondary === 'cthulhu'
        ? pickAliasForMood(getNameGenRuntime().CTHULHU_TITLES, mood)
        : includeAlias
          ? given.en
          : undefined;
    return {
      name: `${surnameEntry.text}·${given.zh}`,
      alias,
      genre: primary,
      secondaryGenre: secondary,
      gender,
      note: '跨界拼接',
      score: 80 + Math.floor(Math.random() * 14),
      surname: surnameEntry.text,
      tailChar: given.zh[given.zh.length - 1],
    };
  }

  if (secondary === 'japanese') {
    const gPool = getNameGenRuntime().JAPANESE_GIVEN.filter((g) => genderMatches(g.g ?? 'n', gender));
    const given = weightedPick(gPool, gPool.map((g) => foreignTierWeight(g.tier, obs)));
    return {
      name: `${surnameEntry.text}${given.zh}`,
      alias: includeAlias ? given.romaji : undefined,
      genre: primary,
      secondaryGenre: secondary,
      gender,
      note: '跨界拼接',
      score: 80 + Math.floor(Math.random() * 14),
      surname: surnameEntry.text,
      tailChar: given.zh[given.zh.length - 1],
    };
  }

  // 中式/异域/赛博/民俗 互相拼接
  const res = generateSingleByGenre(
    secondary,
    { ...options, fixedGivenChar, fixedGivenPos },
    obs,
    existing,
    batchSurnames,
    batchTailChars,
    batchMidChars,
    surnameEntry,
    secondary
  );
  if (!res) return null;
  return {
    ...res,
    genre: primary,
    secondaryGenre: secondary,
    note: res.note ? res.note : '跨界拼接',
  };
}

function generateFromCustomBank(
  bank: ParsedCustomNameBank,
  options: NameGeneratorOptions,
  existing: ExistingNameIndex,
  batchSurnames: Set<string>,
  batchTailChars: Set<string>,
  primaryGenre: NameGenreId
): RawCandidate | null {
  const gender = resolveConcreteGender(options.gender);
  const fixedS = options.fixedSurname.trim();
  const locked = options.fixedGivenChar.trim();

  const givenPool = (() => {
    if (gender === 'male') return [...bank.givenMale, ...bank.givenAny];
    if (gender === 'female') return [...bank.givenFemale, ...bank.givenAny];
    return [...bank.givenAny, ...bank.givenMale, ...bank.givenFemale];
  })();

  const canBuildFromParts =
    (bank.surnames.length > 0 || Boolean(fixedS)) && (givenPool.length > 0 || Boolean(locked));

  // 如果存在完整姓名池，且要么不能拼装要么随机命中
  if (bank.fullNames.length > 0 && (!canBuildFromParts || Math.random() < 0.45)) {
    const filtered = bank.fullNames.filter((n) => {
      if (fixedS && !n.startsWith(fixedS)) return false;
      if (locked && !n.includes(locked[0])) return false;
      return true;
    });
    const pool = filtered.length > 0 ? filtered : fixedS || locked ? [] : bank.fullNames;
    if (pool.length > 0) {
      const name = randomPick(pool);
      const pyTokens = getNamePinyinTokens(name);
      return {
        name,
        alias: options.includeAlias && bank.aliases.length > 0 ? randomPick(bank.aliases) : undefined,
        genre: primaryGenre,
        gender,
        pinyin: pyTokens ? pyTokens.join(' ') : undefined,
        plainPinyin: pyTokens ? pyTokens.map(stripTone).join('') : undefined,
        note: '自定义',
        score: 86,
        surname: extractSurnameForSibling(name),
        tailChar: name[name.length - 1],
        isCustom: true,
      };
    }
  }

  if (!canBuildFromParts) return null;

  const sList = fixedS ? [fixedS] : bank.surnames;
  const sPick = randomPick(sList.filter((s) => !batchSurnames.has(s) || sList.length <= 2));
  let gPick = '';
  if (locked) {
    const otherPool = givenPool.filter((g) => g !== locked[0]);
    if (otherPool.length === 0 || options.lengthMode === 'short') {
      gPick = locked[0];
    } else {
      const other = randomPick(otherPool)[0];
      gPick =
        options.fixedGivenPos === 'first'
          ? `${locked[0]}${other}`
          : options.fixedGivenPos === 'last'
            ? `${other}${locked[0]}`
            : Math.random() < 0.5
              ? `${locked[0]}${other}`
              : `${other}${locked[0]}`;
    }
  } else {
    const filteredGiven = givenPool.filter(
      (g) => !batchTailChars.has(g[g.length - 1]) || givenPool.length <= 3
    );
    gPick = randomPick(filteredGiven.length > 0 ? filteredGiven : givenPool);
  }
  const name = `${sPick}${gPick}`;
  if (isFamousFullName(name)) return null;
  const pyTokens = getNamePinyinTokens(name);
  if (pyTokens && isBlacklistedPinyin(pyTokens)) return null;
  if (existing.exactNames.has(name.toLowerCase())) return null;

  return {
    name,
    alias: options.includeAlias && bank.aliases.length > 0 ? randomPick(bank.aliases) : undefined,
    genre: primaryGenre,
    gender,
    pinyin: pyTokens ? pyTokens.join(' ') : undefined,
    plainPinyin: pyTokens ? pyTokens.map(stripTone).join('') : undefined,
    note: '自定义',
    score: 88,
    surname: sPick,
    tailChar: name[name.length - 1],
    isCustom: true,
  };
}

// ============================================================================
// 主生成入口
// ============================================================================

export function generateCharacterNames(
  options: NameGeneratorOptions,
  existingCharacters?: ReadonlyArray<Pick<Character, 'name' | 'alias'>>
): GeneratedNameCandidate[] {
  const count = Math.max(1, Math.min(40, Math.floor(options.count ?? 8)));
  const obs = clamp01((options.obscurity ?? 50) / 100);
  const validGenres = (options.genres ?? []).filter((g) => VALID_GENRE_IDS.has(g)).slice(0, 2);
  const genres: NameGenreId[] = validGenres.length > 0 ? validGenres : ['modern'];
  const primaryGenre = genres[0];
  const secondaryGenre = genres[1];

  const existing = buildExistingIndex(existingCharacters);
  const customBank = options.customBank;
  const hasCustomContent = Boolean(
    customBank &&
      (customBank.surnames.length > 0 ||
        customBank.givenAny.length > 0 ||
        customBank.givenMale.length > 0 ||
        customBank.givenFemale.length > 0 ||
        customBank.fullNames.length > 0)
  );
  const customOnly = options.customBankMode === 'only' && hasCustomContent;
  const mixCustom = options.customBankMode !== 'only' && hasCustomContent;

  const picked: RawCandidate[] = [];
  const seenNames = new Set<string>();
  const seenPinyins = new Set<string>();
  const batchSurnames = new Set<string>();
  const batchTailChars = new Set<string>();
  const batchMidChars = new Set<string>();

  const maxAttempts = count * 45;
  let attempts = 0;

  while (picked.length < count && attempts < maxAttempts) {
    attempts += 1;

    let cand: RawCandidate | null = null;
    if (customOnly && customBank) {
      cand = generateFromCustomBank(customBank, options, existing, batchSurnames, batchTailChars, primaryGenre);
    } else if (mixCustom && customBank && Math.random() < 0.35) {
      cand = generateFromCustomBank(customBank, options, existing, batchSurnames, batchTailChars, primaryGenre);
    } else if (secondaryGenre && options.fusionMode === 'splice') {
      cand = generateSplicedCandidate(
        primaryGenre,
        secondaryGenre,
        options,
        obs,
        existing,
        batchSurnames,
        batchTailChars,
        batchMidChars
      );
    } else {
      const chosenGenre =
        secondaryGenre && options.fusionMode === 'mix'
          ? picked.length % 2 === 0
            ? primaryGenre
            : secondaryGenre
          : primaryGenre;
      cand = generateSingleByGenre(
        chosenGenre,
        options,
        obs,
        existing,
        batchSurnames,
        batchTailChars,
        batchMidChars
      );
    }

    if (!cand || !cand.name) continue;
    const normName = cand.name.trim().toLowerCase();

    // 硬排除：与已有角色/别名重名、本批内重名
    if (existing.exactNames.has(normName)) continue;
    if (seenNames.has(normName)) continue;

    // 硬排除：与已有中文角色拼音全同音
    if (cand.plainPinyin) {
      if (existing.plainPinyins.has(cand.plainPinyin)) continue;
      // 前半程尽量避免本批内同音
      if (attempts < maxAttempts * 0.8 && seenPinyins.has(cand.plainPinyin)) continue;
    }

    // 批内多样性：未锁姓时避免重复姓氏与尾字；锁姓时严格避免重复中间字与尾字
    const hasLockedSurname = Boolean(options.fixedSurname.trim());
    if (attempts < maxAttempts * 0.72) {
      if (!hasLockedSurname && cand.surname && batchSurnames.has(cand.surname)) continue;
      if (cand.tailChar && batchTailChars.has(cand.tailChar)) {
        // 锁尾字时不阻止尾字相同
        const lockedLast =
          options.fixedGivenChar.trim() && options.fixedGivenPos === 'last' && cand.tailChar === options.fixedGivenChar.trim()[0];
        if (!lockedLast) continue;
      }
      if (hasLockedSurname && cand.givenChars && cand.givenChars.length === 2) {
        const mid = cand.givenChars[0];
        const lockedFirst =
          options.fixedGivenChar.trim() && options.fixedGivenPos === 'first' && mid === options.fixedGivenChar.trim()[0];
        if (!lockedFirst && batchMidChars.has(mid)) continue;
      }
    }

    seenNames.add(normName);
    if (cand.plainPinyin) seenPinyins.add(cand.plainPinyin);
    if (cand.surname) batchSurnames.add(cand.surname);
    if (cand.tailChar) batchTailChars.add(cand.tailChar);
    if (cand.givenChars && cand.givenChars.length === 2) batchMidChars.add(cand.givenChars[0]);

    picked.push(cand);
  }

  return picked
    .sort((a, b) => b.score - a.score)
    .map((item) => ({
      id: makeId('name'),
      name: item.name,
      ...(item.alias ? { alias: item.alias } : {}),
      genre: item.genre,
      ...(item.secondaryGenre ? { secondaryGenre: item.secondaryGenre } : {}),
      gender: item.gender,
      ...(item.pinyin ? { pinyin: item.pinyin } : {}),
      ...(item.note ? { note: item.note } : {}),
      score: item.score,
    }));
}

// ============================================================================
// 自定义词库文本解析（支持 Frontmatter、注释、Markdown 标题分区、无分区混贴）
// ============================================================================

type BankSection =
  | 'surnames'
  | 'givenAny'
  | 'givenMale'
  | 'givenFemale'
  | 'aliases'
  | 'fullNames';

function detectSectionHeading(title: string): BankSection | null {
  const t = title.trim().toLowerCase();
  if (/姓|surname|family/.test(t)) return 'surnames';
  if (/男|male|boy|masculine/.test(t)) return 'givenMale';
  if (/女|female|girl|feminine/.test(t)) return 'givenFemale';
  if (/别名|代号|外号|字号|绰号|称号|表字|笔名|alias|nickname|callsign|epithet|title/.test(t)) {
    return 'aliases';
  }
  if (/全名|姓名|完整|人物列表|名单|full\s*name|fullnames?/.test(t)) return 'fullNames';
  if (/名|通用|中性|given|first|neutral/.test(t)) return 'givenAny';
  return null;
}

function splitTokensFromLine(line: string): string[] {
  const cleaned = line
    .replace(/^[-*•+]\s+/, '')
    .replace(/^\d+[.、)]\s+/, '')
    .replace(/`([^`]*)`/g, '$1')
    .trim();
  if (!cleaned) return [];
  return cleaned
    .split(/[,，、;；|\t]+|\s{2,}|\s+/)
    .map((tok) => tok.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, ''))
    .filter(Boolean);
}

export function parseCustomNameBankText(raw: string): ParsedCustomNameBank {
  const result: ParsedCustomNameBank = {
    surnames: [],
    givenAny: [],
    givenMale: [],
    givenFemale: [],
    aliases: [],
    fullNames: [],
  };
  if (!raw || !raw.trim()) return result;

  const { body } = splitFrontmatter(raw);
  const withoutHtmlComments = body.replace(/<!--[\s\S]*?-->/g, '');
  const lines = withoutHtmlComments.split(/\r?\n/);

  const seen: Record<BankSection, Set<string>> = {
    surnames: new Set(),
    givenAny: new Set(),
    givenMale: new Set(),
    givenFemale: new Set(),
    aliases: new Set(),
    fullNames: new Set(),
  };

  const pushUnique = (sec: BankSection, tok: string) => {
    if (!tok || seen[sec].has(tok)) return;
    seen[sec].add(tok);
    result[sec].push(tok);
  };

  let currentSection: BankSection | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('//') || trimmed.startsWith(';')) continue;
    if (trimmed === '---' || trimmed === '***') continue;

    // Markdown 标题分区
    const headingMatch = /^#{1,6}\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const detected = detectSectionHeading(headingMatch[1]);
      if (detected) {
        currentSection = detected;
      }
      continue;
    }

    // 兼容单行 "姓氏：顾, 沈" 格式
    const colonMatch = /^([^:：]{1,12})[:：]\s*(.+)$/.exec(trimmed);
    if (colonMatch) {
      const sec = detectSectionHeading(colonMatch[1]);
      if (sec) {
        for (const tok of splitTokensFromLine(colonMatch[2])) {
          pushUnique(sec, tok);
        }
        continue;
      }
    }

    // 行内 # 注释（非标题）
    const lineNoComment = trimmed.replace(/\s+#.*$/, '').trim();
    if (!lineNoComment || lineNoComment.startsWith('#')) continue;

    const tokens = splitTokensFromLine(lineNoComment);
    for (const tok of tokens) {
      if (currentSection) {
        pushUnique(currentSection, tok);
      } else {
        // 无分区文本：单字视为名字用字，多字视为完整姓名
        if (Array.from(tok).length === 1) {
          pushUnique('givenAny', tok);
        } else {
          pushUnique('fullNames', tok);
        }
      }
    }
  }

  return result;
}

// ============================================================================
// 姓氏提取与偏好 / 灵感池持久化（仅走 loadVaultStorage / saveVaultStorage）
// ============================================================================

export function extractSurnameForSibling(fullName: string): string {
  const clean = (fullName ?? '').trim();
  if (!clean) return '';

  // 西式/克苏鲁：名·姓 或 First Last
  if (clean.includes('·')) {
    const parts = clean.split('·').map((s) => s.trim()).filter(Boolean);
    return parts.length >= 2 ? parts[parts.length - 1] : '';
  }
  if (/^[A-Za-z][A-Za-z\s.'’-]+$/.test(clean)) {
    const parts = clean.split(/\s+/).filter(Boolean);
    return parts.length >= 2 ? parts[parts.length - 1] : '';
  }

  // 仅包含汉字时：先检查中文复姓，再检查日式多字姓氏，最后取首字
  if (/^[\u4e00-\u9fff]+$/.test(clean)) {
    if (clean.length >= 3) {
      const { COMPOUND_SURNAME_LIST, JAPANESE_SURNAME_LIST } = getNameGenRuntime();
      for (const cs of COMPOUND_SURNAME_LIST) {
        if (clean.startsWith(cs.text)) return cs.text;
      }
      for (const js of JAPANESE_SURNAME_LIST) {
        if (js.zh.length >= 2 && clean.startsWith(js.zh) && clean.length > js.zh.length) {
          return js.zh;
        }
      }
    }
    return clean.length >= 2 ? clean[0] : '';
  }

  return clean[0] ?? '';
}

export function createDefaultBookNamePrefs(): BookNameGeneratorPrefs {
  return {
    genres: ['modern'],
    fusionMode: 'mix',
    gender: 'any',
    mood: 'any',
    era: 'any',
    obscurity: 45,
    lengthMode: 'auto',
    includeAlias: false,
    customBankMode: 'mix',
  };
}

export function loadBookNamePrefs(bookId: string): BookNameGeneratorPrefs {
  const fallback = createDefaultBookNamePrefs();
  if (!bookId) return fallback;
  const raw = loadVaultStorage(`${PREFS_KEY_PREFIX}${bookId}`);
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<BookNameGeneratorPrefs>;
    const genres = Array.isArray(parsed.genres)
      ? parsed.genres.filter((g): g is NameGenreId => VALID_GENRE_IDS.has(g as NameGenreId)).slice(0, 2)
      : fallback.genres;
    return {
      ...fallback,
      ...parsed,
      genres: genres.length > 0 ? genres : fallback.genres,
      obscurity:
        typeof parsed.obscurity === 'number' && Number.isFinite(parsed.obscurity)
          ? Math.max(0, Math.min(100, parsed.obscurity))
          : fallback.obscurity,
    };
  } catch {
    return fallback;
  }
}

export function saveBookNamePrefs(bookId: string, prefs: BookNameGeneratorPrefs): void {
  if (!bookId) return;
  saveVaultStorage(`${PREFS_KEY_PREFIX}${bookId}`, JSON.stringify(prefs));
}

export function loadSavedNamePool(bookId: string): GeneratedNameCandidate[] {
  if (!bookId) return [];
  const raw = loadVaultStorage(`${POOL_KEY_PREFIX}${bookId}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GeneratedNameCandidate[]) : [];
  } catch {
    return [];
  }
}

export function saveSavedNamePool(bookId: string, items: GeneratedNameCandidate[]): void {
  if (!bookId) return;
  saveVaultStorage(`${POOL_KEY_PREFIX}${bookId}`, JSON.stringify(items));
}
