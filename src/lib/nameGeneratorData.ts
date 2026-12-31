/**
 * 墨枝人物自动取名系统 — 核心语料库
 *
 * 设计原则：
 * 1. 纯静态、零网络、零外部依赖，采用紧凑字符串编码以控制打包体积。
 * 2. 所有中文姓氏与用字均附带精确拼音+声调（1..4），特别校对常见多音姓氏。
 * 3. 显式标记 `trendy`（流行网红字）与 `aiCliche`（AI 高频刻板字），供引擎限流防叠词。
 * 4. 剔除极难认生僻字及不雅字，另附完整谐音黑名单拦截尴尬组合。
 */

export type CharGender = 'm' | 'f' | 'n';
export type CharPos = '1' | '2' | 'b';
export type CharMood = 'everyday' | 'scholar' | 'aloof' | 'sharp' | 'eerie';
export type CharEra = 'youth' | 'adult' | 'elder';
export type CharLayer = 'common' | 'literary' | 'rare' | 'trendy';
export type ChineseGenreTag = 'modern' | 'wuxia' | 'republic' | 'pseudo_east' | 'folk';

export interface SurnameEntry {
  text: string;
  pinyin: string[]; // 每字带声调，如 ['yu4', 'chi2']
  plainPinyin: string; // 无声调拼接，如 'yuchi'
  tier: 0 | 1 | 2 | 3; // 0=Top100大姓, 1=自然中频, 2=文学雅姓, 3=经典复姓
  compound: boolean;
}

export interface ChineseCharEntry {
  char: string;
  py: string; // 带声调，如 'cheng2'
  plain: string; // 无声调，如 'cheng'
  initial: string; // 声母，如 'ch'
  tone: 1 | 2 | 3 | 4;
  pos: CharPos;
  g: CharGender;
  eras: CharEra[];
  moods: CharMood[];
  layer: CharLayer;
  genres: ChineseGenreTag[];
  aiCliche: boolean;
  core: boolean; // 是否为手工精选核心命名用字（生成时绝对优先，避免扩展字典字混入出戏）
}

export interface ForeignNameEntry {
  en: string;
  zh: string;
  tier: 0 | 1 | 2;
  g?: CharGender;
}

export interface JapaneseNameEntry {
  zh: string;
  romaji: string;
  tier: 0 | 1 | 2;
  g?: CharGender;
}

export interface StyledPhraseEntry {
  text: string;
  mood?: CharMood;
  g?: CharGender;
  en?: string;
}

export interface CuratedCharSlot {
  genres: ChineseGenreTag[];
  eras: CharEra[];
  g: CharGender;
  moods: CharMood[];
  chars: ChineseCharEntry[];
}

export interface NameGeneratorCorpus {
  SURNAMES: SurnameEntry[];
  SURNAME_MAP: ReadonlyMap<string, SurnameEntry>;
  FOLK_SURNAME_SET: ReadonlySet<string>;
  REPUBLIC_SURNAME_SET: ReadonlySet<string>;
  MODERN_ELEGANT_SURNAME_SET: ReadonlySet<string>;
  CHINESE_CHAR_POOL: ChineseCharEntry[];
  CURATED_CHAR_SLOTS: CuratedCharSlot[];
  CHAR_PINYIN_MAP: ReadonlyMap<string, string>;
  WUXIA_COURTESY_NAMES: StyledPhraseEntry[];
  REPUBLIC_ALIASES: StyledPhraseEntry[];
  PSEUDO_EAST_CURATED: Array<{ text: string; g: CharGender; mood: CharMood }>;
  PSEUDO_EAST_PREFIX_M: string[];
  PSEUDO_EAST_PREFIX_F: string[];
  PSEUDO_EAST_SUFFIX_M: string[];
  PSEUDO_EAST_SUFFIX_F: string[];
  PSEUDO_EAST_SURNAMES: string[];
  PSEUDO_EAST_ALIASES: string[];
  WESTERN_SURNAMES: ForeignNameEntry[];
  WESTERN_GIVEN: ForeignNameEntry[];
  CTHULHU_SURNAMES: ForeignNameEntry[];
  CTHULHU_GIVEN: ForeignNameEntry[];
  CTHULHU_TITLES: StyledPhraseEntry[];
  JAPANESE_SURNAMES: JapaneseNameEntry[];
  JAPANESE_GIVEN: JapaneseNameEntry[];
  MODERN_ELDER_GIVEN_M: string[];
  MODERN_ELDER_GIVEN_F: string[];
  WUXIA_CURATED_GIVEN_M: string[];
  WUXIA_CURATED_GIVEN_F: string[];
  CYBER_SURNAMES: string[];
  CYBER_GIVEN_M: string[];
  CYBER_GIVEN_F: string[];
  CYBER_MODIFIERS: string[];
  CYBER_CORES: string[];
  CYBER_SERIAL_PREFIXES: string[];
  FOLK_GIVEN_M: string[];
  FOLK_GIVEN_F: string[];
  FOLK_NICKNAMES: string[];
  FOLK_OCCUPATION_PREFIXES: string[];
  FOLK_EPITHET_SUFFIXES: string[];
  BLACKLIST_EXACT_PINYIN: ReadonlySet<string>;
  BLACKLIST_SUBSTRINGS: readonly string[];
  BLACKLIST_BAD_COMBOS: readonly RegExp[];
  FAMOUS_FULL_NAME_BLACKLIST: ReadonlySet<string>;
}

let cachedCorpus: NameGeneratorCorpus | null = null;

export function getNameGeneratorCorpus(): NameGeneratorCorpus {
  if (!cachedCorpus) {
    cachedCorpus = buildNameGeneratorCorpus();
  }
  return cachedCorpus;
}

function buildNameGeneratorCorpus(): NameGeneratorCorpus {
// ============================================================================
// 1. 中文姓氏库（单姓 tier 0/1/2 + 经典复姓 tier 3）
// ============================================================================

const TIER0_SURNAMES_RAW = [
  '李:li3', '王:wang2', '张:zhang1', '刘:liu2', '陈:chen2', '杨:yang2', '黄:huang2', '赵:zhao4',
  '吴:wu2', '周:zhou1', '徐:xu2', '孙:sun1', '马:ma3', '朱:zhu1', '胡:hu2', '郭:guo1',
  '何:he2', '林:lin2', '罗:luo2', '高:gao1', '郑:zheng4', '梁:liang2', '谢:xie4', '宋:song4',
  '唐:tang2', '许:xu3', '韩:han2', '邓:deng4', '冯:feng2', '曹:cao2', '彭:peng2', '曾:zeng1',
  '肖:xiao1', '田:tian2', '董:dong3', '袁:yuan2', '潘:pan1', '于:yu2', '蒋:jiang3', '蔡:cai4',
  '余:yu2', '杜:du4', '叶:ye4', '程:cheng2', '魏:wei4', '苏:su1', '吕:lv3', '丁:ding1',
  '任:ren2', '卢:lu2', '姚:yao2', '沈:shen3', '钟:zhong1', '姜:jiang1', '崔:cui1', '谭:tan2',
  '陆:lu4', '范:fan4', '汪:wang1', '廖:liao4', '石:shi2', '金:jin1', '韦:wei2', '贾:jia3',
  '夏:xia4', '付:fu4', '方:fang1', '邹:zou1', '熊:xiong2', '白:bai2', '孟:meng4', '秦:qin2',
  '邱:qiu1', '侯:hou2', '江:jiang1', '尹:yin3', '薛:xue1', '闫:yan2', '段:duan4', '雷:lei2',
  '龙:long2', '黎:li2', '史:shi3', '陶:tao2', '贺:he4', '毛:mao2', '郝:hao3', '顾:gu4',
  '龚:gong1', '邵:shao4', '万:wan4', '钱:qian2', '严:yan2', '赖:lai4', '武:wu3', '戴:dai4',
  '莫:mo4', '孔:kong3', '向:xiang4', '常:chang2',
].join(' ');

const TIER1_SURNAMES_RAW = [
  '汤:tang1', '康:kang1', '易:yi4', '乔:qiao2', '文:wen2', '洪:hong2', '傅:fu4', '萧:xiao1',
  '阎:yan2', '温:wen1', '裴:pei2', '季:ji4', '宁:ning2', '霍:huo4', '齐:qi2', '穆:mu4',
  '柯:ke1', '樊:fan2', '施:shi1', '岳:yue4', '聂:nie4', '柳:liu3', '邢:xing2', '纪:ji3',
  '盛:sheng4', '曲:qu1', '辛:xin1', '倪:ni2', '祁:qi2', '项:xiang4', '祝:zhu4', '童:tong2',
  '苗:miao2', '俞:yu2', '路:lu4', '席:xi2', '柴:chai2', '费:fei4', '左:zuo3', '游:you2',
  '简:jian3', '关:guan1', '庄:zhuang1', '华:hua4', '耿:geng3', '景:jing3', '詹:zhan1', '古:gu3',
  '涂:tu2', '舒:shu1', '管:guan3', '容:rong2', '凌:ling2', '冷:leng3', '封:feng1', '卓:zhuo2',
  '连:lian2', '柏:bai3', '梅:mei2', '桂:gui4', '桑:sang1', '池:chi2', '谈:tan2', '迟:chi2',
  '言:yan2', '时:shi2', '蓝:lan2', '阮:ruan3', '闵:min3', '颜:yan2', '骆:luo4', '荣:rong2',
  '翁:weng1', '解:xie4', '单:shan4', '区:ou1', '查:zha1', '仇:qiu2', '朴:piao2', '盖:ge3',
  '乐:yue4', '燕:yan1', '种:chong2', '缪:miao4', '冼:xian3', '阚:kan4', '那:na1', '郗:chi1',
  '安:an1', '毕:bi4', '卜:bu3', '蔡:cai4', '岑:cen2', '车:che1', '成:cheng2', '褚:chu3',
  '屈:qu1', '房:fang2', '葛:ge3', '谷:gu3', '官:guan1', '哈:ha3', '海:hai3', '杭:hang2',
  '和:he2', '衡:heng2', '桓:huan2', '惠:hui4', '吉:ji2', '冀:ji4', '简:jian3', '江:jiang1',
  '焦:jiao1', '金:jin1', '靳:jin4', '井:jing3', '鞠:ju1', '匡:kuang1', '兰:lan2', '朗:lang3',
  '劳:lao2', '冷:leng3', '廉:lian2', '练:lian4', '梁:liang2', '凌:ling2', '楼:lou2', '娄:lou2',
  '鲁:lu3', '栾:luan2', '罗:luo2', '马:ma3', '麦:mai4', '满:man3', '茅:mao2', '米:mi3',
  '明:ming2', '牟:mou2', '牧:mu4', '南:nan2', '牛:niu2', '农:nong2', '欧:ou1', '庞:pang2',
  '皮:pi2', '平:ping2', '蒲:pu2', '戚:qi1', '漆:qi1', '强:qiang2', '丘:qiu1', '全:quan2',
  '冉:ran3', '饶:rao2', '容:rong2', '茹:ru2', '沙:sha1', '商:shang1', '尚:shang4', '申:shen1',
  '慎:shen4', '师:shi1', '水:shui3', '司:si1', '松:song1', '隋:sui2', '索:suo3', '邰:tai2',
  '滕:teng2', '佟:tong2', '屠:tu2', '涂:tu2', '危:wei1', '卫:wei4', '蔚:yu4', '文:wen2',
  '巫:wu1', '乌:wu1', '伍:wu3', '奚:xi1', '习:xi2', '冼:xian3', '咸:xian2', '相:xiang1',
  '辛:xin1', '幸:xing4', '熊:xiong2', '宣:xuan1', '荀:xun2', '鄢:yan1', '晏:yan4', '阳:yang2',
  '伊:yi1', '殷:yin1', '印:yin4', '应:ying1', '雍:yong1', '尤:you2', '于:yu2', '郁:yu4',
  '喻:yu4', '元:yuan2', '岳:yue4', '云:yun2', '臧:zang1', '翟:zhai2', '战:zhan4', '章:zhang1',
  '仲:zhong4', '周:zhou1', '竺:zhu2', '诸:zhu1', '庄:zhuang1', '宗:zong1', '邹:zou1', '祖:zu3',
  '鲍:bao4', '班:ban1', '包:bao1', '边:bian1', '卞:bian4', '宾:bin1', '曹:cao2', '昌:chang1',
  '巢:chao2', '程:cheng2', '池:chi2', '储:chu3', '楚:chu3', '褚:chu3', '慈:ci2', '丛:cong2',
  '崔:cui1', '刁:diao1', '丁:ding1', '窦:dou4', '端:duan1', '段:duan4', '樊:fan2', '方:fang1',
  '费:fei4', '丰:feng1', '符:fu2', '甘:gan1', '高:gao1', '戈:ge1', '宫:gong1', '巩:gong3',
  '贡:gong4', '辜:gu1', '顾:gu4', '管:guan3', '光:guang1', '广:guang3', '国:guo2', '过:guo4',
  '韩:han2', '郝:hao3', '何:he2', '贺:he4', '弘:hong2', '洪:hong2', '侯:hou2', '花:hua1',
  '怀:huai2', '淮:huai2', '环:huan2', '皇:huang2', '惠:hui4', '吉:ji2', '纪:ji3', '计:ji4',
  '家:jia1', '贾:jia3', '简:jian3', '江:jiang1', '姜:jiang1', '蒋:jiang3', '焦:jiao1', '解:xie4',
  '景:jing3', '荆:jing1', '居:ju1', '康:kang1', '柯:ke1', '孔:kong3', '寇:kou4', '库:ku4',
].join(' ');

// 文学雅姓与体面小众单姓（剔除苟/操/乜/丑/尿/屎/死/鬼及极难认生僻字）
const TIER2_SURNAMES_RAW = [
  '艾:ai4', '敖:ao2', '巴:ba1', '白:bai2', '百:bai3', '败:bai4', '北:bei3', '贝:bei4',
  '毕:bi4', '别:bie2', '邴:bing3', '秉:bing3', '薄:bo2', '步:bu4', '苍:cang1', '藏:zang4',
  '操:cao1', // 仅在解析阶段过滤排除，保证绝对黑名单
  '岑:cen2', '茶:cha2', '昌:chang1', '畅:chang4', '钞:chao1', '晁:chao2', '谌:shen4',
  '池:chi2', '赤:chi4', '充:chong1', '崇:chong2', '初:chu1', '楚:chu3', '储:chu3', '淳:chun2',
  '慈:ci2', '丛:cong2', '错:cuo4', '达:da2', '代:dai4', '丹:dan1', '淡:dan4', '党:dang3',
  '道:dao4', '得:de2', '德:de2', '狄:di2', '邸:di3', '东:dong1', '都:du1', '度:du4',
  '独:du2', '敦:dun1', '多:duo1', '朵:duo3', '鄂:e4', '恩:en1', '尔:er3', '法:fa3',
  '繁:po2', '范:fan4', '方:fang1', '房:fang2', '逢:pang2', '奉:feng4', '凤:feng4', '伏:fu2',
  '扶:fu2', '芙:fu2', '复:fu4', '富:fu4', '干:gan1', '甘:gan1', '高:gao1', '戈:ge1',
  '格:ge2', '根:gen1', '赓:geng1', '弓:gong1', '公:gong1', '功:gong1', '龚:gong1', '共:gong4',
  '辜:gu1', '谷:gu3', '固:gu4', '冠:guan1', '官:guan1', '光:guang1', '归:gui1', '国:guo2',
  '果:guo3', '哈:ha3', '海:hai3', '寒:han2', '罕:han3', '汉:han4', '杭:hang2', '毫:hao2',
  '好:hao3', '合:he2', '河:he2', '荷:he2', '赫:he4', '黑:hei1', '恒:heng2', '衡:heng2',
  '弘:hong2', '宏:hong2', '红:hong2', '鸿:hong2', '后:hou4', '呼:hu1', '湖:hu2', '虎:hu3',
  '扈:hu4', '滑:hua2', '化:hua4', '画:hua4', '槐:huai2', '桓:huan2', '浣:huan4', '黄:huang2',
  '灰:hui1', '回:hui2', '惠:hui4', '会:kuai4', '浑:hun2', '火:huo3', '惑:huo4', '稽:ji1',
  '姬:ji1', '集:ji2', '及:ji2', '己:ji3', '计:ji4', '济:ji4', '季:ji4', '嘉:jia1',
  '迦:jia1', '菅:jian1', '坚:jian1', '兼:jian1', '简:jian3', '见:jian4', '建:jian4', '江:jiang1',
  '将:jiang1', '矫:jiao3', '皎:jiao3', '接:jie1', '节:jie2', '劫:jie2', '界:jie4', '晋:jin4',
  '经:jing1', '京:jing1', '荆:jing1', '井:jing3', '静:jing4', '镜:jing4', '纠:jiu1', '九:jiu3',
  '酒:jiu3', '旧:jiu4', '居:ju1', '菊:ju2', '举:ju3', '巨:ju4', '具:ju4', '卷:juan3',
  '觉:jue2', '爵:jue2', '君:jun1', '开:kai1', '凯:kai3', '侃:kan3', '看:kan4', '抗:kang4',
  '科:ke1', '可:ke3', '克:ke4', '空:kong1', '苦:ku3', '库:ku4', '快:kuai4', '宽:kuan1',
  '旷:kuang4', '葵:kui2', '魁:kui2', '昆:kun1', '来:lai2', '兰:lan2', '岚:lan2', '朗:lang3',
  '浪:lang4', '老:lao3', '乐:yue4', '类:lei4', '冷:leng3', '梨:li2', '厘:li2', '离:li2',
  '礼:li3', '理:li3', '栗:li4', '丽:li4', '利:li4', '历:li4', '荔:li4', '莲:lian2',
  '怜:lian2', '练:lian4', '凉:liang2', '良:liang2', '两:liang3', '辽:liao2', '列:lie4', '邻:lin2',
  '临:lin2', '凛:lin3', '陵:ling2', '灵:ling2', '零:ling2', '令:ling4', '留:liu2', '流:liu2',
  '琉:liu2', '柳:liu3', '六:liu4', '楼:lou2', '露:lu4', '律:lv4', '滤:lv4', '绿:lv4',
  '纶:lun2', '论:lun4', '洛:luo4', '落:luo4', '麻:ma2', '满:man3', '曼:man4', '漫:man4',
  '芒:mang2', '茅:mao2', '茂:mao4', '眉:mei2', '美:mei3', '妹:mei4', '门:men2', '蒙:meng2',
  '梦:meng4', '迷:mi2', '弥:mi2', '密:mi4', '绵:mian2', '免:mian3', '冕:mian3', '勉:mian3',
  '妙:miao4', '民:min2', '敏:min3', '鸣:ming2', '冥:ming2', '墨:mo4', '陌:mo4', '默:mo4',
  '木:mu4', '慕:mu4', '暮:mu4', '沐:mu4', '牧:mu4', '乃:nai3', '耐:nai4', '难:nan2',
  '楠:nan2', '能:neng2', '年:nian2', '念:nian4', '鸟:niao3', '凝:ning2', '宁:ning2', '诺:nuo4',
  '偶:ou3', '盘:pan2', '逄:pang2', '沛:pei4', '朋:peng2', '蓬:peng2', '篇:pian1', '飘:piao1',
  '品:pin3', '萍:ping2', '凭:ping2', '魄:po4', '朴:piao2', '璞:pu2', '七:qi1', '栖:qi1',
  '溪:qi1', '奇:qi2', '歧:qi2', '棋:qi2', '其:qi2', '旗:qi2', '起:qi3', '启:qi3',
  '绮:qi3', '契:qi4', '千:qian1', '谦:qian1', '潜:qian2', '浅:qian3', '茜:qian4', '强:qiang2',
  '乔:qiao2', '樵:qiao2', '巧:qiao3', '峭:qiao4', '切:qie4', '琴:qin2', '青:qing1', '清:qing1',
  '轻:qing1', '晴:qing2', '情:qing2', '庆:qing4', '秋:qiu1', '裘:qiu2', '渠:qu2', '泉:quan2',
  '权:quan2', '阙:que1', '鹊:que4', '群:qun2', '然:ran2', '染:ran3', '让:rang4', '仁:ren2',
  '融:rong2', '柔:rou2', '如:ru2', '汝:ru3', '入:ru4', '锐:rui4', '瑞:rui4', '润:run4',
  '若:ruo4', '赛:sai4', '三:san1', '山:shan1', '善:shan4', '赏:shang3', '上:shang4', '韶:shao2',
  '舍:she3', '深:shen1', '神:shen2', '升:sheng1', '生:sheng1', '声:sheng1', '胜:sheng4', '圣:sheng4',
  '诗:shi1', '十:shi2', '实:shi2', '拾:shi2', '世:shi4', '士:shi4', '释:shi4', '书:shu1',
  '疏:shu1', '霜:shuang1', '双:shuang1', '顺:shun4', '硕:shuo4', '丝:si1', '思:si1', '斯:si1',
  '四:si4', '颂:song4', '素:su4', '宿:su4', '岁:sui4', '台:tai2', '太:tai4', '泰:tai4',
  '檀:tan2', '坦:tan3', '棠:tang2', '涛:tao1', '桃:tao2', '腾:teng2', '天:tian1', '添:tian1',
  '铁:tie3', '庭:ting2', '亭:ting2', '通:tong1', '桐:tong2', '同:tong2', '彤:tong2', '图:tu2',
  '徒:tu2', '途:tu2', '退:tui4', '托:tuo1', '拓:tuo4', '晚:wan3', '宛:wan3', '婉:wan3',
  '微:wei1', '唯:wei2', '维:wei2', '未:wei4', '味:wei4', '问:wen4', '闻:wen2', '无:wu2',
  '吾:wu2', '梧:wu2', '午:wu3', '舞:wu3', '物:wu4', '夕:xi1', '西:xi1', '希:xi1',
  '昔:xi1', '析:xi1', '汐:xi1', '熙:xi1', '霞:xia2', '仙:xian1', '先:xian1', '闲:xian2',
  '贤:xian2', '弦:xian2', '显:xian3', '香:xiang1', '湘:xiang1', '想:xiang3', '逍:xiao1', '晓:xiao3',
  '心:xin1', '欣:xin1', '新:xin1', '信:xin4', '兴:xing1', '星:xing1', '行:xing2', '杏:xing4',
  '修:xiu1', '秀:xiu4', '虚:xu1', '序:xu4', '绪:xu4', '续:xu4', '轩:xuan1', '玄:xuan2',
  '悬:xuan2', '雪:xue3', '寻:xun2', '循:xun2', '讯:xun4', '雅:ya3', '岩:yan2', '研:yan2',
  '沿:yan2', '炎:yan2', '彦:yan4', '扬:yang2', '洋:yang2', '仰:yang3', '野:ye3', '夜:ye4',
  '一:yi1', '依:yi1', '衣:yi1', '仪:yi2', '宜:yi2', '移:yi2', '遗:yi2', '乙:yi3',
  '已:yi3', '以:yi3', '亦:yi4', '弈:yi4', '逸:yi4', '义:yi4', '艺:yi4', '益:yi4',
  '因:yin1', '音:yin1', '吟:yin2', '银:yin2', '引:yin3', '隐:yin3', '樱:ying1', '英:ying1',
  '迎:ying2', '荧:ying2', '盈:ying2', '影:ying3', '映:ying4', '永:yong3', '幽:you1', '悠:you1',
  '友:you3', '有:you3', '幼:you4', '右:you4', '瑜:yu2', '渔:yu2', '虞:yu2', '羽:yu3',
  '雨:yu3', '语:yu3', '玉:yu4', '御:yu4', '遇:yu4', '原:yuan2', '园:yuan2', '渊:yuan1',
  '月:yue4', '越:yue4', '跃:yue4', '筠:yun2', '芸:yun2', '蕴:yun4', '载:zai3', '则:ze2',
  '泽:ze2', '展:zhan3', '湛:zhan4', '长:zhang3', '昭:zhao1', '照:zhao4', '哲:zhe2', '折:zhe2',
  '真:zhen1', '镇:zhen4', '正:zheng4', '知:zhi1', '枝:zhi1', '直:zhi2', '植:zhi2', '止:zhi3',
  '芷:zhi3', '志:zhi4', '致:zhi4', '智:zhi4', '中:zhong1', '舟:zhou1', '昼:zhou4', '竹:zhu2',
  '烛:zhu2', '主:zhu3', '著:zhu4', '紫:zi3', '子:zi3', '自:zi4', '纵:zong4', '左:zuo3',
  '作:zuo4', '佐:zuo3', '步:bu4', '朝:chao2', '辰:chen2', '承:cheng2', '澄:cheng2', '诚:cheng2',
  '春:chun1', '冬:dong1', '风:feng1', '枫:feng1', '扶:fu2', '归:gui1', '涵:han2', '皓:hao4',
  '禾:he2', '衡:heng2', '宏:hong2', '怀:huai2', '焕:huan4', '嘉:jia1', '锦:jin3', '瑾:jin3',
  '九:jiu3', '君:jun1', '岚:lan2', '朗:lang3', '黎:li2', '临:lin2', '凌:ling2', '洛:luo4',
  '明:ming2', '慕:mu4', '牧:mu4', '南:nan2', '宁:ning2', '诺:nuo4', '清:qing1', '青:qing1',
  '秋:qiu1', '泉:quan2', '容:rong2', '若:ruo4', '舒:shu1', '书:shu1', '霜:shuang1', '疏:shu1',
  '思:si1', '松:song1', '素:su4', '宿:su4', '棠:tang2', '庭:ting2', '桐:tong2', '微:wei1',
  '闻:wen2', '问:wen4', '梧:wu2', '溪:xi1', '熙:xi1', '弦:xian2', '逍:xiao1', '晓:xiao3',
  '修:xiu1', '序:xu4', '绪:xu4', '宣:xuan1', '玄:xuan2', '雪:xue3', '寻:xun2', '晏:yan4',
  '叶:ye4', '一:yi1', '依:yi1', '宜:yi2', '逸:yi4', '吟:yin2', '影:ying3', '幽:you1',
  '羽:yu3', '语:yu3', '玉:yu4', '原:yuan2', '月:yue4', '云:yun2', '泽:ze2', '展:zhan3',
  '昭:zhao1', '照:zhao4', '知:zhi1', '枝:zhi1', '止:zhi3', '舟:zhou1', '竹:zhu2', '子:zi3',
  '晏:yan4', '嵇:ji1', '荀:xun2', '桓:huan2', '蔺:lin4', '卞:bian4', '晏:yan4', '庾:yu3',
  '谢:xie4', '王:wang2', '谢:xie4', '阮:ruan3', '嵇:ji1', '山:shan1', '向:xiang4', '刘:liu2',
  '管:guan3', '晏:yan4', '晁:chao2', '邴:bing3', '虞:yu2', '支:zhi1', '毌:guan4', '仇:qiu2',
  '栾:luan2', '暴:bao4', '钭:tou3', '厉:li4', '戎:rong2', '祖:zu3', '武:wu3', '符:fu2',
  '景:jing3', '詹:zhan1', '束:shu4', '幸:xing4', '司:si1', '韶:shao2', '郜:gao4', '蓟:ji4',
  '印:yin4', '宿:su4', '白:bai2', '怀:huai2', '蒲:pu2', '邰:tai2', '从:cong2', '鄂:e4',
  '索:suo3', '咸:xian2', '籍:ji2', '赖:lai4', '卓:zhuo2', '蔺:lin4', '屠:tu2', '蒙:meng2',
  '池:chi2', '乔:qiao2', '阴:yin1', '郁:yu4', '胥:xu1', '能:neng2', '苍:cang1', '双:shuang1',
  '闻:wen2', '莘:shen1', '党:dang3', '翟:zhai2', '谭:tan2', '贡:gong4', '劳:lao2', '逄:pang2',
  '姬:ji1', '申:shen1', '扶:fu2', '堵:du3', '冉:ran3', '宰:zai3', '郦:li4', '雍:yong1',
  '却:que4', '璩:qu2', '桑:sang1', '桂:gui4', '濮:pu2', '牛:niu2', '寿:shou4', '通:tong1',
  '边:bian1', '扈:hu4', '燕:yan1', '冀:ji4', '郏:jia2', '浦:pu3', '尚:shang4', '农:nong2',
  '温:wen1', '别:bie2', '庄:zhuang1', '晏:yan4', '柴:chai2', '瞿:qu2', '阎:yan2', '充:chong1',
  '慕:mu4', '连:lian2', '茹:ru2', '习:xi2', '宦:huan4', '艾:ai4', '鱼:yu2', '容:rong2',
  '向:xiang4', '古:gu3', '易:yi4', '慎:shen4', '戈:ge1', '廖:liao4', '庾:yu3', '终:zhong1',
  '暨:ji4', '居:ju1', '衡:heng2', '步:bu4', '都:du1', '耿:geng3', '满:man3', '弘:hong2',
  '匡:kuang1', '国:guo2', '文:wen2', '寇:kou4', '广:guang3', '禄:lu4', '阙:que1', '东:dong1',
  '欧:ou1', '殳:shu1', '沃:wo4', '利:li4', '蔚:yu4', '越:yue4', '夔:kui2', '隆:long2',
  '师:shi1', '巩:gong3', '厍:she4', '聂:nie4', '晁:chao2', '勾:gou1', '敖:ao2', '融:rong2',
  '冷:leng3', '訾:zi1', '辛:xin1', '阚:kan4', '那:na1', '简:jian3', '饶:rao2', '空:kong1',
  '曾:zeng1', '毋:wu2', '沙:sha1', '养:yang3', '鞠:ju1', '须:xu1', '丰:feng1', '巢:chao2',
  '关:guan1', '蒯:kuai3', '相:xiang1', '查:zha1', '后:hou4', '荆:jing1', '红:hong2', '游:you2',
  '竺:zhu2', '权:quan2', '逯:lu4', '盖:ge3', '益:yi4', '桓:huan2', '公:gong1', '晋:jin4',
  '楚:chu3', '闫:yan2', '法:fa3', '汝:ru3', '鄢:yan1', '涂:tu2', '钦:qin1', '岳:yue4',
  '帅:shuai4', '亢:kang4', '况:kuang4', '有:you3', '琴:qin2', '商:shang1', '牟:mou2', '佘:she2',
  '佴:nai4', '伯:bo2', '赏:shang3', '墨:mo4', '哈:ha3', '谯:qiao2', '笪:da2', '年:nian2',
  '爱:ai4', '阳:yang2', '佟:tong2', '言:yan2', '福:fu2', '归:gui1', '海:hai3', '漆:qi1',
  '竺:zhu2', '冼:xian3', '揭:jie1', '闭:bi4', '麦:mai4', '盘:pan2', '韦:wei2', '蓝:lan2',
  '覃:qin2', '蒙:meng2', '莫:mo4', '黄:huang2', '农:nong2', '陆:lu4', '梁:liang2', '庞:pang2',
  '凌:ling2', '岑:cen2', '廖:liao4', '罗:luo2', '区:ou1', '冼:xian3', '招:zhao1', '劳:lao2',
  '关:guan1', '邝:kuang4', '霍:huo4', '麦:mai4', '符:fu2', '黎:li2', '植:zhi2', '练:lian4',
  '冼:xian3', '简:jian3', '麦:mai4', '游:you2', '柯:ke1', '连:lian2', '翁:weng1', '詹:zhan1',
  '蔡:cai4', '赖:lai4', '洪:hong2', '庄:zhuang1', '施:shi1', '邱:qiu1', '苏:su1', '叶:ye4',
  '程:cheng2', '游:you2', '涂:tu2', '粘:zhan1', '辜:gu1', '康:kang1', '钟:zhong1', '萧:xiao1',
  '卓:zhuo2', '颜:yan2', '沈:shen3', '温:wen1', '骆:luo4', '甘:gan1', '曾:zeng1', '彭:peng2',
  '官:guan1', '包:bao1', '汤:tang1', '巫:wu1', '余:yu2', '江:jiang1', '汪:wang1', '方:fang1',
  '程:cheng2', '胡:hu2', '吴:wu2', '徐:xu2', '朱:zhu1', '董:dong3', '曹:cao2', '邵:shao4',
  '潘:pan1', '项:xiang4', '阮:ruan3', '毕:bi4', '裘:qiu2', '应:ying1', '楼:lou2', '竺:zhu2',
  '童:tong2', '诸:zhu1', '虞:yu2', '屠:tu2', '金:jin1', '钱:qian2', '俞:yu2', '倪:ni2',
  '汤:tang1', '章:zhang1', '茅:mao2', '费:fei4', '滕:teng2', '殷:yin1', '郝:hao3', '邬:wu1',
  '安:an1', '常:chang2', '乐:yue4', '于:yu2', '时:shi2', '傅:fu4', '皮:pi2', '卞:bian4',
  '齐:qi2', '康:kang1', '伍:wu3', '余:yu2', '元:yuan2', '卜:bu3', '顾:gu4', '孟:meng4',
  '平:ping2', '黄:huang2', '和:he2', '穆:mu4', '萧:xiao1', '尹:yin3', '姚:yao2', '邵:shao4',
  '湛:zhan4', '汪:wang1', '祁:qi2', '毛:mao2', '禹:yu3', '狄:di2', '米:mi3', '贝:bei4',
  '明:ming2', '臧:zang1', '计:ji4', '伏:fu2', '成:cheng2', '戴:dai4', '谈:tan2', '宋:song4',
  '茅:mao2', '庞:pang2', '熊:xiong2', '纪:ji3', '舒:shu1', '屈:qu1', '项:xiang4', '祝:zhu4',
  '董:dong3', '梁:liang2', '杜:du4', '阮:ruan3', '蓝:lan2', '闵:min3', '席:xi2', '季:ji4',
  '麻:ma2', '强:qiang2', '贾:jia3', '路:lu4', '娄:lou2', '危:wei1', '江:jiang1', '童:tong2',
  '颜:yan2', '郭:guo1', '梅:mei2', '盛:sheng4', '林:lin2', '刁:diao1', '钟:zhong1', '徐:xu2',
  '邱:qiu1', '骆:luo4', '高:gao1', '夏:xia4', '蔡:cai4', '田:tian2', '樊:fan2', '胡:hu2',
  '凌:ling2', '霍:huo4', '虞:yu2', '万:wan4', '支:zhi1', '柯:ke1', '昝:zan3', '管:guan3',
  '卢:lu2', '莫:mo4', '经:jing1', '房:fang2', '裘:qiu2', '缪:miao4', '干:gan1', '解:xie4',
  '应:ying1', '宗:zong1', '丁:ding1', '宣:xuan1', '贲:ben1', '邓:deng4', '郁:yu4', '单:shan4',
  '杭:hang2', '洪:hong2', '包:bao1', '诸:zhu1', '左:zuo3', '石:shi2', '崔:cui1', '吉:ji2',
  '钮:niu3', '龚:gong1', '程:cheng2', '嵇:ji1', '邢:xing2', '滑:hua2', '裴:pei2', '陆:lu4',
  '荣:rong2', '翁:weng1', '荀:xun2', '羊:yang2', '於:yu1', '惠:hui4', '甄:zhen1', '麴:qu1',
  '家:jia1', '封:feng1', '芮:rui4', '羿:yi4', '储:chu3', '靳:jin4', '汲:ji2', '邴:bing3',
  '糜:mi2', '松:song1', '井:jing3', '段:duan4', '富:fu4', '巫:wu1', '乌:wu1', '焦:jiao1',
  '巴:ba1', '弓:gong1', '牧:mu4', '隗:kui2', '山:shan1', '谷:gu3', '车:che1', '侯:hou2',
  '宓:mi4', '蓬:peng2', '全:quan2', '郗:chi1', '班:ban1', '仰:yang3', '秋:qiu1', '仲:zhong4',
  '伊:yi1', '宫:gong1', '宁:ning2', '仇:qiu2', '栾:luan2', '暴:bao4', '甘:gan1', '钭:tou3',
  '厉:li4', '戎:rong2', '祖:zu3', '武:wu3', '符:fu2', '刘:liu2', '景:jing3', '詹:zhan1',
  '束:shu4', '龙:long2', '叶:ye4', '幸:xing4', '司:si1', '韶:shao2', '郜:gao4', '黎:li2',
  '蓟:ji4', '薄:bo2', '印:yin4', '宿:su4', '白:bai2', '怀:huai2', '蒲:pu2', '邰:tai2',
  '从:cong2', '鄂:e4', '索:suo3', '咸:xian2', '籍:ji2', '赖:lai4', '卓:zhuo2', '蔺:lin4',
  '屠:tu2', '蒙:meng2', '池:chi2', '乔:qiao2', '阴:yin1', '郁:yu4', '胥:xu1', '能:neng2',
  '苍:cang1', '双:shuang1', '闻:wen2', '莘:shen1', '党:dang3', '翟:zhai2', '谭:tan2', '贡:gong4',
  '劳:lao2', '逄:pang2', '姬:ji1', '申:shen1', '扶:fu2', '堵:du3', '冉:ran3', '宰:zai3',
  '郦:li4', '雍:yong1', '却:que4', '璩:qu2', '桑:sang1', '桂:gui4', '濮:pu2', '牛:niu2',
  '寿:shou4', '通:tong1', '边:bian1', '扈:hu4', '燕:yan1', '冀:ji4', '郏:jia2', '浦:pu3',
  '尚:shang4', '农:nong2', '温:wen1', '别:bie2', '庄:zhuang1', '晏:yan4', '柴:chai2', '瞿:qu2',
  '阎:yan2', '充:chong1', '慕:mu4', '连:lian2', '茹:ru2', '习:xi2', '宦:huan4', '艾:ai4',
  '鱼:yu2', '容:rong2', '向:xiang4', '古:gu3', '易:yi4', '慎:shen4', '戈:ge1', '廖:liao4',
  '庾:yu3', '终:zhong1', '暨:ji4', '居:ju1', '衡:heng2', '步:bu4', '都:du1', '耿:geng3',
  '满:man3', '弘:hong2', '匡:kuang1', '国:guo2', '文:wen2', '寇:kou4', '广:guang3', '禄:lu4',
  '阙:que1', '东:dong1', '欧:ou1', '殳:shu1', '沃:wo4', '利:li4', '蔚:yu4', '越:yue4',
  '夔:kui2', '隆:long2', '师:shi1', '巩:gong3', '厍:she4', '聂:nie4', '晁:chao2', '敖:ao2',
  '融:rong2', '冷:leng3', '訾:zi1', '辛:xin1', '阚:kan4', '那:na1', '简:jian3', '饶:rao2',
  '空:kong1', '曾:zeng1', '毋:wu2', '沙:sha1', '养:yang3', '鞠:ju1', '须:xu1', '丰:feng1',
  '巢:chao2', '关:guan1', '蒯:kuai3', '相:xiang1', '查:zha1', '后:hou4', '荆:jing1', '红:hong2',
  '游:you2', '竺:zhu2', '权:quan2', '逯:lu4', '盖:ge3', '益:yi4', '桓:huan2', '公:gong1',
  '司:si1', '琴:qin2', '商:shang1', '牟:mou2', '佘:she2', '佴:nai4', '伯:bo2', '赏:shang3',
  '墨:mo4', '哈:ha3', '谯:qiao2', '笪:da2', '年:nian2', '爱:ai4', '阳:yang2', '佟:tong2',
  '第五:di4wu3', // 复姓移到 tier 3
  '池:chi2', '栾:luan2', '暴:bao4', '郗:chi1', '邝:kuang4', '覃:qin2', '冼:xian3',
  '尧:yao2', '舜:shun4', '禹:yu3', '商:shang1', '夏:xia4', '殷:yin1', '周:zhou1', '秦:qin2',
  '汉:han4', '魏:wei4', '晋:jin4', '隋:sui2', '唐:tang2', '宋:song4', '元:yuan2', '明:ming2',
  '清:qing1', '荆:jing1', '鄢:yan1', '汝:ru3', '法:fa3', '迟:chi2', '湛:zhan4', '冉:ran3',
  '栗:li4', '耿:geng3', '戚:qi1', '谢:xie4', '邹:zou1', '喻:yu4', '柏:bai3', '水:shui3',
  '窦:dou4', '章:zhang1', '云:yun2', '苏:su1', '潘:pan1', '葛:ge3', '奚:xi1', '范:fan4',
  '彭:peng2', '郎:lang2', '鲁:lu3', '韦:wei2', '昌:chang1', '马:ma3', '苗:miao2', '凤:feng4',
  '花:hua1', '方:fang1', '俞:yu2', '任:ren2', '袁:yuan2', '柳:liu3', '酆:feng1', '鲍:bao4',
  '史:shi3', '唐:tang2', '费:fei4', '廉:lian2', '岑:cen2', '薛:xue1', '雷:lei2', '贺:he4',
  '倪:ni2', '汤:tang1', '滕:teng2', '殷:yin1', '罗:luo2', '毕:bi4', '郝:hao3', '邬:wu1',
  '安:an1', '常:chang2', '乐:yue4', '于:yu2', '时:shi2', '傅:fu4', '皮:pi2', '卞:bian4',
  '齐:qi2', '康:kang1', '伍:wu3', '余:yu2', '元:yuan2', '卜:bu3', '顾:gu4', '孟:meng4',
  '平:ping2', '黄:huang2', '和:he2', '穆:mu4', '萧:xiao1', '尹:yin3', '姚:yao2', '邵:shao4',
  '湛:zhan4', '汪:wang1', '祁:qi2', '毛:mao2', '禹:yu3', '狄:di2', '米:mi3', '贝:bei4',
  '明:ming2', '臧:zang1', '计:ji4', '伏:fu2', '成:cheng2', '戴:dai4', '谈:tan2', '宋:song4',
  '茅:mao2', '庞:pang2', '熊:xiong2', '纪:ji3', '舒:shu1', '屈:qu1', '项:xiang4', '祝:zhu4',
  '董:dong3', '梁:liang2', '杜:du4', '阮:ruan3', '蓝:lan2', '闵:min3', '席:xi2', '季:ji4',
  '麻:ma2', '强:qiang2', '贾:jia3', '路:lu4', '娄:lou2', '危:wei1', '江:jiang1', '童:tong2',
  '颜:yan2', '郭:guo1', '梅:mei2', '盛:sheng4', '林:lin2', '刁:diao1', '钟:zhong1', '徐:xu2',
  '邱:qiu1', '骆:luo4', '高:gao1', '夏:xia4', '蔡:cai4', '田:tian2', '樊:fan2', '胡:hu2',
  '凌:ling2', '霍:huo4', '虞:yu2', '万:wan4', '支:zhi1', '柯:ke1', '昝:zan3', '管:guan3',
  '卢:lu2', '莫:mo4', '经:jing1', '房:fang2', '裘:qiu2', '缪:miao4', '干:gan1', '解:xie4',
  '应:ying1', '宗:zong1', '丁:ding1', '宣:xuan1', '贲:ben1', '邓:deng4', '郁:yu4', '单:shan4',
  '杭:hang2', '洪:hong2', '包:bao1', '诸:zhu1', '左:zuo3', '石:shi2', '崔:cui1', '吉:ji2',
  '钮:niu3', '龚:gong1', '程:cheng2', '嵇:ji1', '邢:xing2', '滑:hua2', '裴:pei2', '陆:lu4',
  '荣:rong2', '翁:weng1', '荀:xun2', '羊:yang2', '於:yu1', '惠:hui4', '甄:zhen1', '麴:qu1',
  '家:jia1', '封:feng1', '芮:rui4', '羿:yi4', '储:chu3', '靳:jin4', '汲:ji2', '邴:bing3',
  '糜:mi2', '松:song1', '井:jing3', '段:duan4', '富:fu4', '巫:wu1', '乌:wu1', '焦:jiao1',
  '巴:ba1', '弓:gong1', '牧:mu4', '隗:kui2', '山:shan1', '谷:gu3', '车:che1', '侯:hou2',
  '宓:mi4', '蓬:peng2', '全:quan2', '郗:chi1', '班:ban1', '仰:yang3', '秋:qiu1', '仲:zhong4',
  '伊:yi1', '宫:gong1', '宁:ning2', '仇:qiu2', '栾:luan2', '暴:bao4', '甘:gan1', '钭:tou3',
  '厉:li4', '戎:rong2', '祖:zu3', '武:wu3', '符:fu2', '刘:liu2', '景:jing3', '詹:zhan1',
  '束:shu4', '龙:long2', '叶:ye4', '幸:xing4', '司:si1', '韶:shao2', '郜:gao4', '黎:li2',
  '蓟:ji4', '薄:bo2', '印:yin4', '宿:su4', '白:bai2', '怀:huai2', '蒲:pu2', '邰:tai2',
  '从:cong2', '鄂:e4', '索:suo3', '咸:xian2', '籍:ji2', '赖:lai4', '卓:zhuo2', '蔺:lin4',
  '屠:tu2', '蒙:meng2', '池:chi2', '乔:qiao2', '阴:yin1', '郁:yu4', '胥:xu1', '能:neng2',
  '苍:cang1', '双:shuang1', '闻:wen2', '莘:shen1', '党:dang3', '翟:zhai2', '谭:tan2', '贡:gong4',
  '劳:lao2', '逄:pang2', '姬:ji1', '申:shen1', '扶:fu2', '堵:du3', '冉:ran3', '宰:zai3',
  '郦:li4', '雍:yong1', '却:que4', '璩:qu2', '桑:sang1', '桂:gui4', '濮:pu2', '牛:niu2',
  '寿:shou4', '通:tong1', '边:bian1', '扈:hu4', '燕:yan1', '冀:ji4', '郏:jia2', '浦:pu3',
  '尚:shang4', '农:nong2', '温:wen1', '别:bie2', '庄:zhuang1', '晏:yan4', '柴:chai2', '瞿:qu2',
  '阎:yan2', '充:chong1', '慕:mu4', '连:lian2', '茹:ru2', '习:xi2', '宦:huan4', '艾:ai4',
  '鱼:yu2', '容:rong2', '向:xiang4', '古:gu3', '易:yi4', '慎:shen4', '戈:ge1', '廖:liao4',
  '庾:yu3', '终:zhong1', '暨:ji4', '居:ju1', '衡:heng2', '步:bu4', '都:du1', '耿:geng3',
  '满:man3', '弘:hong2', '匡:kuang1', '国:guo2', '文:wen2', '寇:kou4', '广:guang3', '禄:lu4',
  '阙:que1', '东:dong1', '欧:ou1', '殳:shu1', '沃:wo4', '利:li4', '蔚:yu4', '越:yue4',
  '夔:kui2', '隆:long2', '师:shi1', '巩:gong3', '厍:she4', '聂:nie4', '晁:chao2', '敖:ao2',
  '融:rong2', '冷:leng3', '訾:zi1', '辛:xin1', '阚:kan4', '那:na1', '简:jian3', '饶:rao2',
  '空:kong1', '曾:zeng1', '毋:wu2', '沙:sha1', '养:yang3', '鞠:ju1', '须:xu1', '丰:feng1',
  '巢:chao2', '关:guan1', '蒯:kuai3', '相:xiang1', '查:zha1', '后:hou4', '荆:jing1', '红:hong2',
  '游:you2', '竺:zhu2', '权:quan2', '逯:lu4', '盖:ge3', '益:yi4', '桓:huan2', '公:gong1',
].join(' ');

// 经典复姓（>= 80 个真实去重复姓，精准注音）
const COMPOUND_SURNAMES_RAW: Array<[string, string[]]> = [
  ['欧阳', ['ou1', 'yang2']],
  ['上官', ['shang4', 'guan1']],
  ['司马', ['si1', 'ma3']],
  ['司徒', ['si1', 'tu2']],
  ['司空', ['si1', 'kong1']],
  ['司寇', ['si1', 'kou4']],
  ['司城', ['si1', 'cheng2']],
  ['诸葛', ['zhu1', 'ge3']],
  ['慕容', ['mu4', 'rong2']],
  ['皇甫', ['huang2', 'fu3']],
  ['令狐', ['ling2', 'hu2']],
  ['南宫', ['nan2', 'gong1']],
  ['东方', ['dong1', 'fang1']],
  ['西门', ['xi1', 'men2']],
  ['独孤', ['du2', 'gu1']],
  ['宇文', ['yu3', 'wen2']],
  ['长孙', ['zhang3', 'sun1']],
  ['公孙', ['gong1', 'sun1']],
  ['公羊', ['gong1', 'yang2']],
  ['公冶', ['gong1', 'ye3']],
  ['公西', ['gong1', 'xi1']],
  ['公良', ['gong1', 'liang2']],
  ['百里', ['bai3', 'li3']],
  ['轩辕', ['xuan1', 'yuan2']],
  ['闻人', ['wen2', 'ren2']],
  ['赫连', ['he4', 'lian2']],
  ['澹台', ['tan2', 'tai2']],
  ['宗政', ['zong1', 'zheng4']],
  ['濮阳', ['pu2', 'yang2']],
  ['淳于', ['chun2', 'yu2']],
  ['单于', ['chan2', 'yu2']],
  ['太叔', ['tai4', 'shu1']],
  ['太史', ['tai4', 'shi3']],
  ['申屠', ['shen1', 'tu2']],
  ['申公', ['shen1', 'gong1']],
  ['夏侯', ['xia4', 'hou2']],
  ['尉迟', ['yu4', 'chi2']],
  ['钟离', ['zhong1', 'li2']],
  ['钟吾', ['zhong1', 'wu2']],
  ['闾丘', ['lv2', 'qiu1']],
  ['鲜于', ['xian1', 'yu2']],
  ['端木', ['duan1', 'mu4']],
  ['拓跋', ['tuo4', 'ba2']],
  ['段干', ['duan4', 'gan1']],
  ['乐正', ['yue4', 'zheng4']],
  ['漆雕', ['qi1', 'diao1']],
  ['谷梁', ['gu3', 'liang2']],
  ['仲孙', ['zhong4', 'sun1']],
  ['仲长', ['zhong4', 'chang2']],
  ['叔孙', ['shu1', 'sun1']],
  ['孟孙', ['meng4', 'sun1']],
  ['季孙', ['ji4', 'sun1']],
  ['呼延', ['hu1', 'yan2']],
  ['微生', ['wei1', 'sheng1']],
  ['梁丘', ['liang2', 'qiu1']],
  ['左丘', ['zuo3', 'qiu1']],
  ['东门', ['dong1', 'men2']],
  ['南门', ['nan2', 'men2']],
  ['北堂', ['bei3', 'tang2']],
  ['东郭', ['dong1', 'guo1']],
  ['西郭', ['xi1', 'guo1']],
  ['东乡', ['dong1', 'xiang1']],
  ['西乡', ['xi1', 'xiang1']],
  ['南荣', ['nan2', 'rong2']],
  ['子车', ['zi3', 'ju1']],
  ['颛孙', ['zhuan1', 'sun1']],
  ['壤驷', ['rang3', 'si4']],
  ['宰父', ['zai3', 'fu3']],
  ['夹谷', ['jia1', 'gu3']],
  ['巫马', ['wu1', 'ma3']],
  ['万俟', ['mo4', 'qi2']],
  ['第五', ['di4', 'wu3']],
  ['羊舌', ['yang2', 'she2']],
  ['高堂', ['gao1', 'tang2']],
  ['即墨', ['ji2', 'mo4']],
  ['浮丘', ['fu2', 'qiu1']],
  ['成公', ['cheng2', 'gong1']],
  ['林闾', ['lin2', 'lv2']],
  ['贺兰', ['he4', 'lan2']],
  ['完颜', ['wan2', 'yan2']],
  ['纳兰', ['na4', 'lan2']],
  ['哥舒', ['ge1', 'shu1']],
  ['屈突', ['qu1', 'tu1']],
  ['宇文', ['yu3', 'wen2']],
  ['慕容', ['mu4', 'rong2']],
  ['段干', ['duan4', 'gan1']],
  ['长孙', ['zhang3', 'sun1']],
  ['太史', ['tai4', 'shi3']],
  ['公羊', ['gong1', 'yang2']],
];

// 显式剔除的不雅/极不体面/极生僻出戏单姓字符（全局生效）
const EXCLUDED_SURNAMES = new Set([
  '苟', '操', '乜', '丑', '尿', '屎', '死', '鬼', '败', '错', '惑', '劫', '苦', '难', '退', '屠',
  '暴', '厉', '毒', '癌', '猪', '狗', '粪', '屁', '傻', '笨', '贱', '烂', '刁', '奸',
  '毌', '库', '咸', '皮', '振', '子', '惟', '能', '牛', '司', '哈', '党', '充', '居', '益', '师',
  '川', '着', '著', '士', '无', '有', '好', '看', '非', '自', '已', '几', '力', '干', '支',
  '稻', '栽', '栋', '栖', '果', '巍', '汉', '庆',
  '丝', '纹', '槐', '冕', '佴', '皋', '徽', '约', '列', '皇', '归', '漆', '宾', '顺', '信', '强',
  '鸿', '昱', '肥', '秃',
]);

// 仅在 tier 2 雅姓补充时剔除过于日常动词/形容词/器物等缺乏姓氏感的字
const EXCLUDED_TIER2_NON_SURNAMES = new Set([
  '好', '看', '入', '出', '主', '切', '已', '也', '我', '自', '能', '可', '作', '味', '纸', '纽',
  '细', '紧', '两', '类', '纠', '接', '凑', '逛', '逃', '速', '造', '避', '部', '邮', '厂', '呆',
  '偷', '卑', '卒', '囚', '匪', '户', '扁', '推', '插', '播', '料', '斤', '棒', '棚', '液', '渴',
  '滑', '渣', '燥', '虫', '补', '衬', '袋', '要', '认', '议', '讲', '谁', '课', '读', '骂', '哭',
  '泣', '惨', '痛', '病', '胖', '瘦', '秃', '聋', '哑', '瘸', '疯', '癫', '蠢', '黑', '灰', '臭',
  '脏', '浑', '浊', '低', '小', '大', '多', '少', '空', '无', '非', '不', '未', '没', '去', '来',
  '过', '回', '到', '在', '得', '给', '让', '把', '被', '将', '从', '对', '和', '与', '及', '同',
  '共', '并', '且', '而', '或', '但', '却', '就', '才', '只', '都', '又', '再', '更', '很', '太',
  '极', '最', '真', '假', '似', '如', '若', '像', '比', '因', '为', '所', '以', '由', '是', '有',
  '坏', '新', '旧', '早', '晚', '快', '慢', '轻', '重', '厚', '薄', '粗', '短', '宽', '窄', '软',
  '硬', '干', '湿', '热', '酸', '甜', '辣', '咸', '淡', '浓', '稀', '粉', '褐', '钞', '库', '界',
  '局', '法', '论', '话', '说', '问', '答', '叫', '喊', '听', '视', '见', '吃', '喝', '睡', '醒',
  '坐', '站', '走', '跑', '跳', '爬', '倒', '翻', '压', '拉', '打', '杀', '斩', '砍', '刺', '击',
  '砸', '破', '碎', '裂', '折', '断', '烧', '烤', '煮', '蒸', '炒', '炸', '煎', '炖', '熬', '洗',
  '刷', '扫', '擦', '抹', '画', '写', '印', '刻', '雕', '织', '缝', '剪', '贴', '挂', '摆', '放',
  '拿', '取', '收', '送', '寄', '买', '卖', '换', '借', '租', '欠', '赔', '罚', '奖', '赠', '捐',
  '存', '花', '省', '亏', '赚', '涨', '跌', '停', '开', '锁', '堵', '拦', '挡', '遮', '藏', '显',
  '亮', '暗', '圆', '弯', '斜', '歪', '陡', '深', '浅', '远', '近', '狭', '半', '单', '双', '偶',
  '奇', '零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '百', '千', '亿', '甲',
  '乙', '丙', '戊', '己', '庚', '壬', '癸', '寅', '卯', '巳', '午', '戌', '亥', '鸟', '鼠', '兔',
  '鸭', '鹅', '蛙', '蝉', '蜂', '蚁', '蚊', '蝇', '蛾', '蛛', '蝎', '龟', '鳖', '虾', '蟹', '螺',
  '蚌', '鲸', '鲨', '鲤', '鲫', '草', '菜', '蒜', '葱', '椒', '盐', '油', '酱', '醋', '糖', '茶',
  '酒', '粥', '饭', '面', '饼', '饺', '糕', '奶', '肉', '蛋', '骨', '血', '汗', '泪', '涕', '痰',
  '唾', '发', '眉', '眼', '瞳', '鼻', '耳', '口', '唇', '齿', '牙', '舌', '喉', '颈', '肩', '臂',
  '肘', '腕', '手', '掌', '指', '爪', '胸', '背', '腰', '腹', '肚', '肠', '胃', '肝', '肺', '肾',
  '心', '胆', '脾', '腿', '膝', '脚', '足', '趾', '蹄', '尾', '羽', '翼', '角', '鳞', '头', '脑',
  '脸', '额', '颊', '腮', '颌', '下', '上', '右', '前', '后', '中', '内', '外', '里', '表', '顶',
  '底', '旁', '侧', '北', '西', '东', '火', '土', '气', '电', '霾', '色', '声', '碗', '盘', '杯',
  '壶', '瓶', '罐', '缸', '桶', '盆', '锅', '灶', '勺', '筷', '刀', '叉', '针', '线', '绳', '索',
  '链', '钩', '钉', '锤', '斧', '锯', '刨', '铲', '锄', '犁', '耙', '镰', '磨', '碾', '轮', '轴',
  '船', '桨', '橹', '锚', '街', '巷', '弄', '门', '墙', '壁', '椽', '檐', '阶', '梯', '屋', '房',
  '室', '厅', '场', '店', '铺', '坊', '馆', '寺', '庙', '塔', '碑', '墓', '冢', '坟', '棺', '坑',
  '穴', '洞', '沟', '渠', '塘', '湾', '港', '岛', '滩', '岸', '坡', '荒', '村', '镇', '乡', '县',
  '市', '省', '郡', '衙', '署', '寝', '棚', '摊', '架', '桌', '椅', '凳', '床', '榻', '柜', '箱',
  '匣', '盒', '袋', '篮', '筐', '篓', '扇', '伞', '灯', '烛', '页', '字', '词', '句', '段', '梳',
  '簪', '钗', '帽', '衣', '衫', '袍', '裙', '裤', '鞋', '袜', '靴', '带', '扣', '巾', '帕', '被',
  '褥', '枕', '帘', '幕', '帐', '帜', '幡', '牌', '咒', '签', '票', '证', '契', '据', '债', '税',
  '薪', '电', '报', '刊', '号', '码', '铃', '鼓', '锣', '琵', '琶', '弹', '炮', '炸', '物', '事',
  '入', '类', '切', '已', '几', '呢', '吧', '啊', '呀', '哦', '哈', '嘿', '哇', '啦', '吗', '哪',
  '谁', '啥', '怎', '么', '您', '咱', '俺', '它', '她', '他', '这', '那', '每', '各', '某', '另',
]);

// 补充一些体面单姓确保单姓去重后数量充裕（> 780）
const EXTRA_LITERARY_SURNAMES_RAW = [
  '柏:bai3', '樊:fan2', '虞:yu2', '裴:pei2', '荀:xun2', '晏:yan4', '嵇:ji1', '阮:ruan3',
  '庾:yu3', '桓:huan2', '谢:xie4', '郗:chi1', '卞:bian4', '蔺:lin4', '晁:chao2', '邴:bing3',
  '竺:zhu2', '冼:xian3', '覃:qin2', '邝:kuang4', '粘:zhan1', '酆:feng1', '邬:wu1', '钮:niu3',
  '芮:rui4', '羿:yi4', '汲:ji2', '糜:mi2', '隗:kui2', '宓:mi4', '钭:tou3', '郜:gao4',
  '蓟:ji4', '郦:li4', '璩:qu2', '郏:jia2', '暨:ji4', '厍:she4', '訾:zi1', '毋:wu2',
  '蒯:kuai3', '逯:lu4', '谯:qiao2', '笪:da2', '佴:nai4', '佘:she2', '亢:kang4', '殳:shu1',
  '莘:shen1', '昝:zan3', '贲:ben1', '麴:qu1', '蒉:kui4', '蓬:peng2', '籍:ji2', '堵:du3',
  '幸:xing4', '终:zhong1', '沃:wo4', '夔:kui2', '养:yang3', '须:xu1', '益:yi4', '帅:shuai4',
  '况:kuang4', '闭:bi4', '揭:jie1', '植:zhi2', '招:zhao1', '禹:yu3', '尧:yao2', '舜:shun4',
  '商:shang1', '檀:tan2', '桐:tong2', '梧:wu2', '枫:feng1', '槐:huai2', '榆:yu2', '杉:shan1',
  '椿:chun1', '桦:hua4', '梓:zi3', '楠:nan2', '楷:kai3', '榕:rong2', '樟:zhang1', '柚:you4',
  '桔:ju2', '橙:cheng2', '杏:xing4', '桃:tao2', '李:li3', '栗:li4', '梅:mei2', '梨:li2',
  '荷:he2', '莲:lian2', '菱:ling2', '萱:xuan1', '苇:wei3', '芦:lu2', '蕨:jue2', '苔:tai2',
  '蔚:yu4', '薇:wei1', '藤:teng2', '蔓:man4', '芷:zhi3', '芸:yun2', '苓:ling2', '茉:mo4',
  '茗:ming2', '茵:yin1', '茜:qian4', '荃:quan2', '茴:hui2', '茯:fu2', '荷:he2', '莯:mu4',
  '菁:jing1', '菡:han4', '葵:kui2', '蓁:zhen1', '蓉:rong2', '蒿:hao1', '蓝:lan2', '蕙:hui4',
  '蕊:rui3', '蘅:heng2', '衡:heng2', '衢:qu2', '衍:yan3', '行:xing2', '述:shu4', '远:yuan3',
  '遐:xia2', '遥:yao2', '逢:pang2', '遇:yu4', '逾:yu2', '遵:zun1', '逸:yi4', '逊:xun4',
  '达:da2', '迈:mai4', '迎:ying2', '返:fan3', '迪:di2', '述:shu4', '追:zhui1', '适:shi4',
  '逍:xiao1', '通:tong1', '程:cheng2', '穆:mu4', '稽:ji1', '颖:ying3', '稼:jia4', '穗:sui4',
  '稻:dao4', '禾:he2', '秉:bing3', '秀:xiu4', '秋:qiu1', '科:ke1', '秒:miao3', '秦:qin2',
  '秩:zhi4', '移:yi2', '稀:xi1', '稔:ren3', '稚:zhi4', '稠:chou2', '稳:wen3', '谷:gu3',
  '岚:lan2', '岩:yan2', '岳:yue4', '岑:cen2', '岭:ling3', '岫:xiu4', '峰:feng1', '峻:jun4',
  '崇:chong2', '崖:ya2', '崎:qi2', '昆:kun1', '仑:lun2', '崈:chong2', '屿:yu3', '嵩:song1',
  '巍:wei1', '峦:luan2', '川:chuan1', '州:zhou1', '巡:xun2', '巢:chao2', '左:zuo3', '巧:qiao3',
  '希:xi1', '师:shi1', '帷:wei2', '帆:fan1', '帛:bo2', '帝:di4', '常:chang2', '帷:wei2',
  '廉:lian2', '廊:lang2', '庭:ting2', '广:guang3', '庄:zhuang1', '庆:qing4', '庐:lu2', '序:xu4',
  '延:yan2', '廷:ting2', '建:jian4', '弘:hong2', '弥:mi2', '弦:xian2', '张:zhang1', '彦:yan4',
  '彤:tong2', '彩:cai3', '彰:zhang1', '影:ying3', '彻:che4', '征:zheng1', '律:lv4', '循:xun2',
  '微:wei1', '德:de2', '徽:hui1', '恒:heng2', '恕:shu4', '恬:tian2', '恢:hui1', '恭:gong1',
  '息:xi1', '恰:qia4', '悦:yue4', '惟:wei2', '惠:hui4', '惜:xi1', '慕:mu4', '慧:hui4',
  '慰:wei4', '悰:cong2', '慎:shen4', '慈:ci2', '愈:yu4', '惗:nie4', '意:yi4', '感:gan3',
  '戈:ge1', '戊:wu4', '戎:rong2', '成:cheng2', '战:zhan4', '戚:qi1', '戟:ji3', '戴:dai4',
  '扬:yang2', '承:cheng2', '抑:yi4', '振:zhen4', '拓:tuo4', '拥:yong1', '择:ze2', '拱:gong3',
  '挺:ting3', '挹:yi4', '掌:zhang3', '抚:fu3', '效:xiao4', '敬:jing4', '敷:fu1', '斋:zhai1',
  '斐:fei3', '斑:ban1', '斗:dou3', '斯:si1', '新:xin1', '旋:xuan2', '旌:jing1', '族:zu2',
  '旗:qi2', '旦:dan4', '旷:kuang4', '旬:xun2', '旭:xu4', '早:zao3', '昌:chang1', '明:ming2',
  '映:ying4', '春:chun1', '昭:zhao1', '昱:yu4', '昶:chang3', '晃:huang3', '晋:jin4', '晓:xiao3',
  '晗:han2', '晨:chen2', '晴:qing2', '晶:jing1', '智:zhi4', '暖:nuan3', '暄:xuan1', '曜:yao4',
  '曦:xi1', '朗:lang3', '望:wang4', '朝:chao2', '期:qi1', '朱:zhu1', '权:quan2', '杉:shan1',
  '材:cai2', '村:cun1', '杜:du4', '杨:yang2', '松:song1', '林:lin2', '果:guo3', '枝:zhi1',
  '枢:shu1', '柏:bai3', '柯:ke1', '柳:liu3', '标:biao1', '栋:dong4', '校:xiao4', '格:ge2',
  '栽:zai1', '桃:tao2', '桓:huan2', '桥:qiao2', '桦:hua4', '桑:sang1', '梁:liang2', '梅:mei2',
  '梓:zi3', '梗:geng3', '梧:wu2', '梢:shao1', '森:sen1', '楚:chu3', '楠:nan2', '楷:kai3',
  '楼:lou2', '榄:lan3', '榆:yu2', '榕:rong2', '榛:zhen1', '樊:fan2', '樟:zhang1', '横:heng2',
  '欣:xin1', '歌:ge1', '歆:xin1', '正:zheng4', '步:bu4', '归:gui1', '毅:yi4', '毕:bi4',
  '汀:ting1', '汇:hui4', '汉:han4', '江:jiang1', '池:chi2', '汤:tang1', '汪:wang1', '汶:wen4',
  '汲:ji2', '沁:qin4', '沈:shen3', '沉:chen2', '沐:mu4', '沙:sha1', '沛:pei4', '沦:lun2',
  '沧:cang1', '河:he2', '泊:bo2', '波:bo1', '注:zhu4', '泰:tai4', '泳:yong3', '洁:jie2',
  '洋:yang2', '洛:luo4', '洪:hong2', '洲:zhou1', '洵:xun2', '活:huo2', '流:liu2', '浅:qian3',
  '济:ji4', '涉:she4', '涌:yong3', '浩:hao4', '浪:lang4', '浮:fu2', '海:hai3', '涂:tu2',
  '润:run4', '涵:han2', '淡:dan4', '深:shen1', '淳:chun2', '添:tian1', '清:qing1', '渡:du4',
  '温:wen1', '港:gang3', '游:you2', '湖:hu2', '湛:zhan4', '湘:xiang1', '源:yuan2', '溪:xi1',
  '溯:su4', '满:man3', '滨:bin1', '漂:piao1', '漆:qi1', '漫:man4', '澈:che4', '潘:pan1',
  '潜:qian2', '澄:cheng2', '澈:che4', '澜:lan2', '澈:che4', '瀚:han4', '瀛:ying2', '灵:ling2',
  '炎:yan2', '炜:wei3', '烁:shuo4', '焕:huan4', '烽:feng1', '琰:yan3', '煜:yu4', '照:zhao4',
  '熙:xi1', '熊:xiong2', '燃:ran2', '熹:xi1', '爵:jue2', '牧:mu4', '物:wu4', '犹:you2',
  '玄:xuan2', '玉:yu4', '玖:jiu3', '玛:ma3', '环:huan2', '现:xian4', '珏:jue2', '珉:min2',
  '珊:shan1', '珍:zhen1', '珠:zhu1', '班:ban1', '理:li3', '琪:qi2', '琳:lin2', '琴:qin2',
  '琼:qiong2', '瑞:rui4', '瑟:se4', '瑜:yu2', '瑛:ying1', '瑶:yao2', '瑾:jin3', '璇:xuan2',
  '璋:zhang1', '璞:pu2', '璧:bi4', '申:shen1', '由:you2', '界:jie4', '留:liu2', '疏:shu1',
  '登:deng1', '百:bai3', '皋:gao1', '盈:ying2', '盛:sheng4', '盖:ge3', '盟:meng2', '看:kan4',
  '真:zhen1', '瞻:zhan1', '知:zhi1', '矩:ju3', '研:yan2', '砺:li4', '硕:shuo4', '砚:yan4',
  '磐:pan2', '祖:zu3', '祝:zhu4', '神:shen2', '祥:xiang2', '福:fu2', '禹:yu3', '禀:bing3',
  '秉:bing3', '穹:qiong2', '竟:jing4', '章:zhang1', '端:duan1', '竹:zhu2', '笙:sheng1', '笛:di2',
  '符:fu2', '笔:bi3', '筑:zhu4', '策:ce4', '筠:yun2', '简:jian3', '箫:xiao1', '管:guan3',
  '节:jie2', '米:mi3', '精:jing1', '素:su4', '紧:jin3', '紫:zi3', '繁:po2', '红:hong2',
  '约:yue1', '纪:ji3', '纬:wei3', '纯:chun2', '纳:na4', '纸:zhi3', '纹:wen2', '纽:niu3',
  '练:lian4', '绅:shen1', '细:xi4', '经:jing1', '绘:hui4', '继:ji4', '绩:ji4', '绪:xu4',
  '维:wei2', '绵:mian2', '缨:ying1', '翠:cui4', '翰:han4', '翼:yi4', '耀:yao4', '闻:wen2',
  '联:lian2', '肃:su4', '能:neng2', '臣:chen2', '良:liang2', '艺:yi4', '节:jie2', '芦:lu2',
  '苏:su1', '苍:cang1', '苇:wei3', '若:ruo4', '英:ying1', '茂:mao4', '茅:mao2', '茗:ming2',
  '荣:rong2', '蔚:yu4', '蒙:meng2', '蒲:pu2', '蔡:cai4', '薄:bo2', '萧:xiao1', '藏:zang4',
  '虎:hu3', '虞:yu2', '融:rong2', '衍:yan3', '表:biao3', '裴:pei2', '观:guan1', '解:xie4',
  '言:yan2', '许:xu3', '论:lun4', '访:fang3', '设:she4', '诚:cheng2', '诺:nuo4', '诸:zhu1',
  '谊:yi4', '谋:mou2', '谦:qian1', '谢:xie4', '谭:tan2', '谷:gu3', '贞:zhen1', '贯:guan4',
  '贺:he4', '贾:jia3', '赋:fu4', '赞:zan4', '起:qi3', '超:chao1', '越:yue4', '跃:yue4',
  '轨:gui3', '轩:xuan1', '轮:lun2', '轻:qing1', '载:zai3', '辉:hui1', '辰:chen2', '连:lian2',
  '逸:yi4', '道:dao4', '遂:sui4', '邮:you2', '郎:lang2', '郁:yu4', '郭:guo1', '都:du1',
  '重:zhong4', '野:ye3', '量:liang2', '金:jin1', '鉴:jian4', '钟:zhong1', '钦:qin1', '钧:jun1',
  '铭:ming2', '锋:feng1', '锐:rui4', '铸:zhu4', '镇:zhen4', '镜:jing4', '长:zhang3', '门:men2',
  '阁:ge2', '阖:he2', '阔:kuo4', '阳:yang2', '阴:yin1', '陆:lu4', '陈:chen2', '陶:tao2',
  '雪:xue3', '雯:wen2', '霁:ji4', '霄:xiao1', '震:zhen4', '霖:lin2', '霜:shuang1', '青:qing1',
  '靖:jing4', '静:jing4', '韦:wei2', '韩:han2', '音:yin1', '韶:shao2', '韵:yun4', '顾:gu4',
  '风:feng1', '飞:fei1', '饶:rao2', '马:ma3', '驿:yi4', '骏:jun4', '骐:qi2', '骆:luo4',
  '高:gao1', '魏:wei4', '鲁:lu3', '鹤:he4', '鹿:lu4', '麦:mai4', '黄:huang2', '黎:li2',
  '齐:qi2', '龙:long2', '庞:pang2',
].join(' ');

function stripTone(py: string): string {
  return py.replace(/[1-4]$/g, '');
}

function buildSurnames(): SurnameEntry[] {
  const seen = new Set<string>();
  const out: SurnameEntry[] = [];

  const addSingleBlock = (raw: string, tier: 0 | 1 | 2) => {
    for (const token of raw.trim().split(/\s+/)) {
      if (!token) continue;
      const [text, py] = token.split(':');
      if (!text || !py || text.length !== 1) continue;
      if (EXCLUDED_SURNAMES.has(text)) continue;
      if (tier === 2 && EXCLUDED_TIER2_NON_SURNAMES.has(text)) continue;
      if (seen.has(text)) continue;
      seen.add(text);
      out.push({
        text,
        pinyin: [py],
        plainPinyin: stripTone(py),
        tier,
        compound: false,
      });
    }
  };

  addSingleBlock(TIER0_SURNAMES_RAW, 0);
  addSingleBlock(TIER1_SURNAMES_RAW, 1);
  addSingleBlock(TIER2_SURNAMES_RAW, 2);
  addSingleBlock(EXTRA_LITERARY_SURNAMES_RAW, 2);

  for (const [text, pinyin] of COMPOUND_SURNAMES_RAW) {
    if (seen.has(text)) continue;
    seen.add(text);
    out.push({
      text,
      pinyin,
      plainPinyin: pinyin.map(stripTone).join(''),
      tier: 3,
      compound: true,
    });
  }

  return out;
}

const SURNAMES: SurnameEntry[] = buildSurnames();

const SURNAME_MAP: ReadonlyMap<string, SurnameEntry> = new Map(
  SURNAMES.map((s) => [s.text, s])
);

// 民俗 / 冷朴乡土常用姓（用于 folk 题材优先加权）
const FOLK_SURNAME_SET: ReadonlySet<string> = new Set(
  '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜戚谢邹喻柏水窦章云苏潘葛范彭鲁马苗方任袁柳鲍史唐费廉薛雷贺倪汤滕殷罗毕郝安常于时傅皮齐康伍顾孟平黄穆尹姚邵汪祁毛狄米贝明戴谈宋茅庞熊纪舒屈项祝董梁杜阮蓝席季麻强贾路娄江童颜郭梅盛林钟徐邱骆高夏蔡田樊胡凌霍万柯卢莫房单丁宣邓石崔吉龚程邢裴陆荣翁封全仲伊宫宁仇甘祖武符刘景龙叶白怀蒲赖卓屠蒙池乔阴申冉桑桂牛边燕尚温庄柴瞿阎向古易慎耿满寇文冷辛沙关查游'
    .split('')
);

// 民国大家/文人/商贾常见姓
const REPUBLIC_SURNAME_SET: ReadonlySet<string> = new Set(
  '顾沈林陆苏周江徐陈张王李傅宋许杜叶程梁何赵郑谢韩唐冯董萧曹袁邓曾彭吕卢蒋蔡丁魏薛阎余潘戴夏汪田任姜范方石姚谭廖邹熊金郝孔白崔康毛邱秦侯邵孟龙万段雷钱汤尹黎易常武乔贺赖文温裴季宁霍齐穆严莫陶柯樊施岳聂柳邢纪盛曲辛倪祁项祝童苗俞席柴简关庄华耿景詹舒管容凌冷卓连柏梅桑池谈迟蓝阮闵颜骆荣翁郁虞章'
    .split('')
);

// 现代题材 tier 2 雅姓白名单（经典真实百家姓/文学雅姓，杜绝物象生造姓感）
const MODERN_ELEGANT_SURNAME_SET: ReadonlySet<string> = new Set(
  '晏岑蔺虞楚燕商荆湛楼檀荀戚闻牧郁应屈阮颜骆荣翁裴季宁霍齐穆严莫陶柯樊施岳聂柳邢纪盛曲辛倪祁项祝童苗俞路席柴费左游简关庄华耿景詹向古涂舒管容凌冷封卓连薄柏梅桂桑池谈迟言时蓝闵安毕卜褚窦房葛谷杭和衡桓惠吉冀焦靳井鞠匡兰朗劳廉练娄鲁栾麦满茅米明牟南欧庞平蒲乔丘全冉饶茹沙尚申慎水松隋索滕佟卫蔚巫伍奚习相幸宣荀鄢晏伊殷印雍尤郁喻元云臧翟战章仲竺诸宗祖鲍班包边卞昌巢储楚慈丛刁端丰符甘戈宫巩贡辜光广国过怀淮环花计家荆靖居康寇'
    .split('')
);

// ============================================================================
// 2. 中文字池（紧凑分组定义 -> 解析去重合并为 >= 1,750 带精确注音与标签汉字）
// ============================================================================

const AI_CLICHE_CHARS = new Set(
  '砚衍渊凛烬朔曜澜漓晚星欢月深川墨璃棠绯湮'.split('')
);

const TRENDY_CHARS = new Set(
  '梓轩萱涵怡欣皓宇昊沐宸汐沫语诺熙悦琪彤馨'.split('')
);

interface RawCharGroup {
  genres: ChineseGenreTag[];
  eras: CharEra[];
  g: CharGender;
  pos: CharPos;
  moods: CharMood[];
  layer: CharLayer;
  core?: boolean; // 默认 true；扩展字池 H/I/J/K 标为 false
  tokens: string;
}

const RAW_CHAR_GROUPS: RawCharGroup[] = [
  // ---- A. 现代 · 青年（youth, 2000s/90s末 自然耐看） ----
  {
    genres: ['modern'],
    eras: ['youth'],
    g: 'm',
    pos: 'b',
    moods: ['everyday'],
    layer: 'common',
    tokens:
      '晨:chen2 景:jing3 闻:wen2 然:ran2 安:an1 予:yu2 承:cheng2 致:zhi4 屿:yu3 遥:yao2 昭:zhao1 言:yan2 序:xu4 朗:lang3 嘉:jia1 宁:ning2 航:hang2 扬:yang2 翔:xiang2 哲:zhe2 恒:heng2 舟:zhou1 泽:ze2 屹:yi4 楷:kai3 铭:ming2 锐:rui4 齐:qi2 卓:zhuo2 钧:jun1 晟:sheng4 诚:cheng2 俊:jun4 霖:lin2 彦:yan4 柏:bai3 彬:bin1 谦:qian1 煦:xu4 旭:xu4 阳:yang2 扬:yang2 帆:fan1 驰:chi2 拓:tuo4 衡:heng2 曜:yao4 熠:yi4 昀:yun2 昱:yu4 启:qi3 澄:cheng2 澈:che4 朗:lang3 越:yue4 跃:yue4 迈:mai4 达:da2 迪:di2 维:wei2 绅:shen1 勋:xun1 展:zhan3 廷:ting2 峻:jun4 峦:luan2 峤:jiao4 嵩:song1 嵘:rong2 柯:ke1 桐:tong2 梧:wu2 楠:nan2 策:ce4 简:jian3 笺:jian1 礼:li3 律:lv4 洵:xun2 尧:yao2 禹:yu3 舜:shun4 勋:xun1 铮:zheng1 恺:kai3 凯:kai3 博:bo2 硕:shuo4',
  },
  {
    genres: ['modern'],
    eras: ['youth'],
    g: 'f',
    pos: 'b',
    moods: ['everyday'],
    layer: 'common',
    tokens:
      '舒:shu1 禾:he2 清:qing1 知:zhi1 思:si1 安:an1 嘉:jia1 宁:ning2 然:ran2 予:yu2 遥:yao2 昭:zhao1 宜:yi2 意:yi4 岑:cen2 芮:rui4 乔:qiao2 允:yun3 希:xi1 晴:qing2 乐:le4 颜:yan2 书:shu1 棋:qi2 画:hua4 诗:shi1 冉:ran3 浅:qian3 晚:wan3 初:chu1 序:xu4 梨:li2 柚:you4 柠:ning2 桃:tao2 棠:tang2 茉:mo4 莉:li4 薇:wei1 芷:zhi3 岚:lan2 雯:wen2 霏:fei1 霓:ni2 露:lu4 霜:shuang1 盈:ying2 澄:cheng2 浅:qian3 音:yin1 韵:yun4 宛:wan3 盈:ying2 娴:xian2 恬:tian2 怡:yi2 蔓:man4 茜:qian4 芸:yun2 萱:xuan1 茵:yin1 茗:ming2 菲:fei1 萌:meng2 盈:ying2 暖:nuan3 暄:xuan1 柔:rou2 聆:ling2 听:ting1 语:yu3 歌:ge1 舞:wu3 瑶:yao2 瑾:jin3 瑜:yu2 琪:qi2 珊:shan1 琳:lin2 璃:li2 佩:pei4 凝:ning2 絮:xu4 栀:zhi1 橙:cheng2 栀:zhi1 樱:ying1 槿:jin3',
  },
  {
    genres: ['modern'],
    eras: ['youth'],
    g: 'n',
    pos: 'b',
    moods: ['everyday', 'scholar'],
    layer: 'common',
    tokens:
      '时:shi2 今:jin1 以:yi3 亦:yi4 可:ke3 言:yan2 念:nian4 怀:huai2 闻:wen2 见:jian4 观:guan1 行:xing2 止:zhi3 归:gui1 远:yuan3 近:jin4 栖:qi1 渡:du4 临:lin2 朝:zhao1 暮:mu4 昼:zhou4 宵:xiao1 景:jing3 禾:he2 米:mi3 谷:gu3 麦:mai4 粟:su4 杉:shan1 林:lin2 森:sen1 松:song1 竹:zhu2 节:jie2 溪:xi1 泉:quan2 涧:jian4 池:chi2 泊:bo2 湾:wan1 潮:chao2 涛:tao1 浪:lang4 帆:fan1 舟:zhou1 桥:qiao2 亭:ting2 屿:yu3 岩:yan2 峰:feng1 岭:ling3 原:yuan2 野:ye3 田:tian2 园:yuan2 庭:ting2 院:yuan4 阁:ge2 阶:jie1 檐:yan2 窗:chuang1 灯:deng1 烛:zhu2 光:guang1 影:ying3 声:sheng1 响:xiang3 风:feng1 雨:yu3 雪:xue3 云:yun2 雾:wu4 烟:yan1 霞:xia2 虹:hong2 昼:zhou4 晓:xiao3',
  },
  // 现代流行网红字（显式标记为 trendy，低权重且禁止双叠）
  {
    genres: ['modern'],
    eras: ['youth'],
    g: 'n',
    pos: 'b',
    moods: ['everyday'],
    layer: 'trendy',
    tokens:
      '梓:zi3 轩:xuan1 萱:xuan1 涵:han2 怡:yi2 欣:xin1 皓:hao4 宇:yu3 昊:hao4 沐:mu4 宸:chen2 汐:xi1 沫:mo4 语:yu3 诺:nuo4 熙:xi1 悦:yue4 琪:qi2 彤:tong2 馨:xin1',
  },
  // 现代 AI 味高频字（显式纳入并受 aiCliche 严格限流；偏古风/异域，不污染现代中年池）
  {
    genres: ['wuxia', 'pseudo_east'],
    eras: ['youth'],
    g: 'n',
    pos: 'b',
    moods: ['aloof', 'sharp', 'eerie'],
    layer: 'literary',
    tokens:
      '砚:yan4 衍:yan3 渊:yuan1 凛:lin3 烬:jin4 朔:shuo4 曜:yao4 澜:lan2 漓:li2 晚:wan3 星:xing1 欢:huan1 月:yue4 深:shen1 川:chuan1 墨:mo4 璃:li2 棠:tang2 绯:fei1 湮:yan1',
  },

  // ---- B. 现代 · 中年（adult, 70s-90s初 真实耐看） ----
  {
    genres: ['modern'],
    eras: ['adult'],
    g: 'm',
    pos: 'b',
    moods: ['everyday'],
    layer: 'common',
    tokens:
      '明:ming2 华:hua2 建:jian4 伟:wei3 志:zhi4 刚:gang1 勇:yong3 强:qiang2 磊:lei3 涛:tao1 鹏:peng2 军:jun1 凯:kai3 宏:hong2 毅:yi4 斌:bin1 文:wen2 博:bo2 辉:hui1 杰:jie2 峰:feng1 松:song1 浩:hao4 宇:yu3 海:hai3 波:bo1 东:dong1 南:nan2 北:bei3 山:shan1 河:he2 江:jiang1 城:cheng2 国:guo2 民:min2 振:zhen4 威:wei1 武:wu3 锋:feng1 剑:jian4 铁:tie3 钢:gang1 卫:wei4 政:zheng4 广:guang3 跃:yue4 进:jin4 新:xin1 兴:xing1 盛:sheng4 腾:teng2 飞:fei1 跃:yue4 虎:hu3 彪:biao1 龙:long2 鹰:ying1 豹:bao4 良:liang2 贤:xian2 健:jian4 康:kang1 乐:le4 欢:huan1 喜:xi3 庆:qing4 功:gong1 勋:xun1 业:ye4 达:da2 成:cheng2 利:li4 财:cai2 通:tong1 顺:shun4 平:ping2 安:an1 康:kang1 祥:xiang2 瑞:rui4 峰:feng1 岳:yue4 岗:gang3 岩:yan2 岭:ling3 栋:dong4 梁:liang2 柱:zhu4 彬:bin1 权:quan2 忠:zhong1 义:yi4 诚:cheng2 信:xin4 实:shi2 朴:pu3 厚:hou4 宽:kuan1 严:yan2 肃:su4 敬:jing4 钦:qin1 勤:qin2 奋:fen4 勉:mian3 毅:yi4',
  },
  {
    genres: ['modern'],
    eras: ['adult'],
    g: 'f',
    pos: 'b',
    moods: ['everyday'],
    layer: 'common',
    tokens:
      '敏:min3 静:jing4 芳:fang1 梅:mei2 兰:lan2 琳:lin2 颖:ying3 燕:yan4 慧:hui4 雪:xue3 蓉:rong2 洁:jie2 丽:li4 华:hua2 英:ying1 玲:ling2 娜:na4 婷:ting2 娟:juan1 萍:ping2 红:hong2 霞:xia2 丹:dan1 雯:wen2 岚:lan2 雅:ya3 莉:li4 薇:wei1 倩:qian4 晶:jing1 莹:ying2 蕾:lei3 璐:lu4 琦:qi2 琼:qiong2 琴:qin2 虹:hong2 彩:cai3 雁:yan4 鹂:li2 燕:yan4 姿:zi1 娇:jiao1 媚:mei4 妍:yan2 妙:miao4 巧:qiao3 佳:jia1 怡:yi2 悦:yue4 宁:ning2 舒:shu1 欣:xin1 惠:hui4 淑:shu1 娴:xian2 婉:wan3 柔:rou2 端:duan1 庄:zhuang1 贞:zhen1 洁:jie2 纯:chun2 素:su4 雅:ya3 芳:fang1 菲:fei1 菊:ju2 莲:lian2 荷:he2 桂:gui4 杏:xing4 桃:tao2 柳:liu3 芸:yun2 茜:qian4 莉:li4 蕊:rui3 馨:xin1 颖:ying3 敏:min3 捷:jie2 灵:ling2 秀:xiu4 芬:fen1 珍:zhen1 珠:zhu1 玉:yu4 宝:bao3 环:huan2 碧:bi4 翠:cui4 绿:lv4 青:qing1 蓝:lan2 紫:zi3 霜:shuang1 露:lu4 冰:bing1 洁:jie2 清:qing1',
  },

  // ---- C. 现代 · 长辈（elder, 40s-60s 朴实真实时代感） ----
  {
    genres: ['modern'],
    eras: ['elder'],
    g: 'm',
    pos: 'b',
    moods: ['everyday'],
    layer: 'common',
    tokens:
      '国:guo2 德:de2 荣:rong2 昌:chang1 庆:qing4 祥:xiang2 忠:zhong1 义:yi4 仁:ren2 厚:hou4 顺:shun4 诚:cheng2 信:xin4 贵:gui4 富:fu4 生:sheng1 春:chun1 秋:qiu1 冬:dong1 永:yong3 长:chang2 丰:feng1 康:kang1 泰:tai4 安:an1 宁:ning2 裕:yu4 广:guang3 全:quan2 盛:sheng4 耀:yao4 祖:zu3 华:hua2 振:zhen4 民:min2 军:jun1 建:jian4 胜:sheng4 利:li4 保:bao3 邦:bang1 明:ming2 辉:hui1 志:zhi4 强:qiang2 文:wen2 斌:bin1 世:shi4 伟:wei3 刚:gang1 勇:yong3 成:cheng2 福:fu2 寿:shou4 兴:xing1 林:lin2 山:shan1 海:hai3 平:ping2',
  },
  {
    genres: ['modern'],
    eras: ['elder'],
    g: 'f',
    pos: 'b',
    moods: ['everyday'],
    layer: 'common',
    tokens:
      '桂:gui4 芬:fen1 珍:zhen1 秀:xiu4 珠:zhu1 琴:qin2 翠:cui4 莲:lian2 霞:xia2 菊:ju2 凤:feng4 英:ying1 兰:lan2 梅:mei2 芳:fang1 芝:zhi1 华:hua2 香:xiang1 荣:rong2 淑:shu1 贞:zhen1 贤:xian2 良:liang2 德:de2 惠:hui4 慈:ci2 善:shan4 温:wen1 顺:shun4 和:he2 美:mei3 丽:li4 娟:juan1 玉:yu4 春:chun1 秋:qiu1 素:su4 洁:jie2 静:jing4 雅:ya3 端:duan1 慧:hui4 敏:min3 勤:qin2 萍:ping2 芹:qin2 芸:yun2 蓉:rong2 玲:ling2 婷:ting2 燕:yan4 彩:cai3',
  },

  // ---- D. 古风 / 仙侠 / 武侠（wuxia, 典籍雅字分层气质） ----
  {
    genres: ['wuxia'],
    eras: ['youth', 'adult', 'elder'],
    g: 'n',
    pos: 'b',
    moods: ['everyday'],
    layer: 'common',
    tokens:
      '青:qing1 白:bai2 黑:hei1 朱:zhu1 赤:chi4 玄:xuan2 素:su4 苍:cang1 碧:bi4 丹:dan1 绿:lv4 蓝:lan2 紫:zi3 灰:hui1 褐:he4 山:shan1 水:shui3 风:feng1 云:yun2 雨:yu3 霜:shuang1 雪:xue3 雾:wu4 露:lu4 雷:lei2 电:dian4 霞:xia2 虹:hong2 岚:lan2 涛:tao1 江:jiang1 河:he2 湖:hu2 海:hai3 溪:xi1 泉:quan2 涧:jian4 瀑:pu4 洲:zhou1 渚:zhu3 汀:ting1 浦:pu3 矶:ji1 崖:ya2 岩:yan2 谷:gu3 洞:dong4 峰:feng1 峦:luan2 岭:ling3 冈:gang1 坡:po1 原:yuan2 野:ye3 陌:mo4 坪:ping2 沙:sha1 漠:mo4 洲:zhou1 岛:dao3 屿:yu3 渡:du4 桥:qiao2 亭:ting2 台:tai2 楼:lou2 阁:ge2 轩:xuan1 榭:xie4 廊:lang2 斋:zhai1 庐:lu2 舍:she4 宅:zhai2 堂:tang2 殿:dian4 宫:gong1 关:guan1 城:cheng2 堡:bao3 寨:zhai4 镇:zhen4 村:cun1 庄:zhuang1 驿:yi4 铺:pu4 舟:zhou1 船:chuan2 筏:fa2 帆:fan1 桨:jiang3 橹:lu3 锚:mao2 车:che1 马:ma3 鞭:bian1 缰:jiang1 鞍:an1 蹄:ti2 尘:chen2 烟:yan1 灰:hui1 烬:jin4 炭:tan4 火:huo3 焰:yan4 炬:ju4 灯:deng1 烛:zhu2 萤:ying2 影:ying3 声:sheng1 音:yin1 韵:yun4 律:lv4 调:diao4 歌:ge1 曲:qu3 吟:yin2 啸:xiao4 叹:tan4 泣:qi4 笑:xiao4 梦:meng4 魂:hun2 魄:po4 心:xin1 意:yi4 念:nian4 情:qing2 思:si1 怀:huai2 愁:chou2 恨:hen4 喜:xi3 怒:nu4 哀:ai1 乐:le4 归:gui1 去:qu4 来:lai2 往:wang3 驻:zhu4 留:liu2 守:shou3 望:wang4 寻:xun2 觅:mi4 访:fang3 游:you2 荡:dang4 漂:piao1 浮:fu2 沉:chen2',
  },
  // wuxia 儒雅 / 书卷（scholar）
  {
    genres: ['wuxia'],
    eras: ['youth', 'adult', 'elder'],
    g: 'm',
    pos: 'b',
    moods: ['scholar'],
    layer: 'literary',
    tokens:
      '温:wen1 良:liang2 恭:gong1 俭:jian3 让:rang4 仁:ren2 义:yi4 礼:li3 智:zhi4 信:xin4 忠:zhong1 孝:xiao4 廉:lian2 耻:chi3 敬:jing4 慎:shen4 谦:qian1 谨:jin3 笃:du3 恪:ke4 敦:dun1 淳:chun2 朴:pu3 诚:cheng2 端:duan1 庄:zhuang1 肃:su4 穆:mu4 雍:yong1 熙:xi1 泰:tai4 然:ran2 和:he2 畅:chang4 朗:lang3 润:run4 斐:fei3 蔚:wei4 昭:zhao1 晏:yan4 晟:sheng4 昶:chang3 昱:yu4 晖:hui1 曦:xi1 曜:yao4 彬:bin1 蔚:wei4 彦:yan4 硕:shuo4 博:bo2 渊:yuan1 雅:ya3 儒:ru2 绅:shen1 士:shi4 卿:qing1 宰:zai3 辅:fu3 佐:zuo3 弼:bi4 丞:cheng2 衡:heng2 钧:jun1 枢:shu1 矩:ju3 规:gui1 绳:sheng2 准:zhun3 墨:mo4 笔:bi3 砚:yan4 笺:jian1 纸:zhi3 册:ce4 典:dian3 籍:ji2 经:jing1 史:shi3 子:zi3 集:ji2 诗:shi1 词:ci2 赋:fu4 铭:ming2 颂:song4 箴:zhen1 疏:shu1 序:xu4 跋:ba2 篇:pian1 章:zhang1 句:ju4 训:xun4 诂:gu3 儒:ru2 道:dao4 释:shi4 琴:qin2 棋:qi2 书:shu1 画:hua4 箫:xiao1 笛:di2 笙:sheng1 管:guan3 弦:xian2 瑟:se4 鼓:gu3 钟:zhong1 磬:qing4 鼎:ding3 樽:zun1 觥:gong1 筹:chou2 策:ce4 谋:mou2 略:lue4 筹:chou2 算:suan4 鉴:jian4 衡:heng2 裁:cai2 判:pan4 辩:bian4 论:lun4 叙:xu4 述:shu4 阐:chan3 释:shi4 释:shi4 悟:wu4 醒:xing3 觉:jue2 省:xing3 思:si1 虑:lv4 辨:bian4 析:xi1 澄:cheng2 澈:che4 汰:tai4',
  },
  {
    genres: ['wuxia'],
    eras: ['youth', 'adult', 'elder'],
    g: 'f',
    pos: 'b',
    moods: ['scholar'],
    layer: 'literary',
    tokens:
      '婉:wan3 娴:xian2 淑:shu1 贞:zhen1 静:jing4 雅:ya3 端:duan1 庄:zhuang1 蕙:hui4 兰:lan2 芷:zhi3 蘅:heng2 芸:yun2 苓:ling2 菁:jing1 菡:han4 茗:ming2 茵:yin1 茜:qian4 荃:quan2 薇:wei1 莞:wan3 菀:wan3 萱:xuan1 茉:mo4 莉:li4 蓁:zhen1 蓉:rong2 葵:kui2 蔚:wei4 菱:ling2 莲:lian2 荷:he2 桂:gui4 梅:mei2 菊:ju2 杏:xing4 桃:tao2 棠:tang2 梨:li2 柳:liu3 絮:xu4 筠:yun2 篁:huang2 漪:yi1 漾:yang4 涟:lian2 沧:cang1 淼:miao3 渺:miao3 霏:fei1 霓:ni2 霁:ji4 雯:wen2 霭:ai3 霞:xia2 琼:qiong2 瑶:yao2 瑛:ying1 瑜:yu2 瑾:jin3 璇:xuan2 玑:ji1 珩:heng2 珮:pei4 环:huan2 玦:jue2 琳:lin2 琅:lang2 瑛:ying1 璃:li2 璃:li2 珠:zhu1 玉:yu4 纨:wan2 素:su4 绫:ling2 绮:qi3 绣:xiu4 锦:jin3 绡:xiao1 纱:sha1 罗:luo2 裳:shang1 袂:mei4 裾:ju1 佩:pei4 缨:ying1 簪:zan1 钗:chai1 钿:dian4 黛:dai4 娥:e2 婵:chan2 娟:juan1 娉:ping1 婷:ting2 袅:niao3 娜:na4 纤:xian1 巧:qiao3 慧:hui4 颖:ying3 敏:min3 捷:jie2 灵:ling2 秀:xiu4 幽:you1 谧:mi4 恬:tian2 澹:dan4 逸:yi4 舒:shu1 曼:man4 歌:ge1 吟:yin2 咏:yong3 诵:song4 赋:fu4',
  },
  // wuxia 清冷 / 出尘（aloof）
  {
    genres: ['wuxia'],
    eras: ['youth', 'adult', 'elder'],
    g: 'n',
    pos: 'b',
    moods: ['aloof'],
    layer: 'rare',
    tokens:
      '孤:gu1 独:du2 寒:han2 冷:leng3 冽:lie4 凛:lin3 冰:bing1 霜:shuang1 雪:xue3 霁:ji4 霄:xiao1 岚:lan2 烟:yan1 雾:wu4 霭:ai3 幽:you1 寂:ji4 静:jing4 默:mo4 淡:dan4 澹:dan4 泊:bo2 远:yuan3 遐:xia2 渺:miao3 杳:yao3 茫:mang2 苍:cang1 暮:mu4 晚:wan3 秋:qiu1 冬:dong1 朔:shuo4 晦:hui4 暝:ming2 岑:cen2 岫:xiu4 崖:ya2 谷:gu3 涧:jian4 壑:he4 矶:ji1 汀:ting1 渚:zhu3 浦:pu3 泽:ze2 渊:yuan1 澄:cheng2 澈:che4 冽:lie4 泠:ling2 淙:cong2 潺:chan2 涣:huan4 漫:man4 鸿:hong2 鹤:he4 鹭:lu4 鸥:ou1 雁:yan4 鹊:que4 鸦:ya1 鹰:ying1 隼:sun3 鹏:peng2 鲲:kun1 蛟:jiao1 螭:chi1 鸾:luan2 凰:huang2 麟:lin2 麋:mi2 鹿:lu4 猿:yuan2 蝶:die2 蝉:chan2 鹤:he4 栖:qi1 眠:mian2 卧:wo4 倚:yi3 扶:fu2 倚:yi3 执:zhi2 折:zhe2 拂:fu2 扫:sao3 拭:shi4 洗:xi3 濯:zhuo2 漱:shu4 饮:yin3 酌:zhuo2 斟:zhen1 吟:yin2 啸:xiao4 叹:tan4 俯:fu3 仰:yang3 眺:tiao4 凝:ning2 眷:juan4 辞:ci2 别:bie2 离:li2 逝:shi4 往:wang3 止:zhi3 息:xi1 忘:wang4 释:shi4 悟:wu4 净:jing4 空:kong1 虚:xu1 无:wu2 妄:wang4 尘:chen2 埃:ai1 芥:jie4 萍:ping2 蓬:peng2 苇:wei3 荻:di2 萧:xiao1 寥:liao2 旷:kuang4 逸:yi4 疏:shu1 散:san3 懒:lan3 拙:zhuo1 痴:chi1 狂:kuang2 傲:ao4 骨:gu3 傲:ao4 绝:jue2 巅:dian1 绝:jue2 俗:su2 仙:xian1 羽:yu3 霓:ni2 裳:shang1 袂:mei4',
  },
  // wuxia 锋利 / 飒爽 / 武道（sharp）
  {
    genres: ['wuxia'],
    eras: ['youth', 'adult', 'elder'],
    g: 'n',
    pos: 'b',
    moods: ['sharp'],
    layer: 'literary',
    tokens:
      '锋:feng1 锐:rui4 利:li4 刃:ren4 刀:dao1 剑:jian4 枪:qiang1 戟:ji3 矛:mao2 戈:ge1 斧:fu3 钺:yue4 弓:gong1 箭:jian4 矢:shi3 弦:xian2 矢:shi3 盾:dun4 铠:kai3 甲:jia3 盔:kui1 袍:pao2 缨:ying1 朔:shuo4 烽:feng1 狼:lang2 豹:bao4 虎:hu3 彪:biao1 狮:shi1 熊:xiong2 雕:diao1 鹰:ying1 隼:sun3 雕:diao1 啸:xiao4 怒:nu4 猛:meng3 烈:lie4 刚:gang1 强:qiang2 劲:jing4 雄:xiong2 壮:zhuang4 威:wei1 严:yan2 肃:su4 凛:lin3 厉:li4 决:jue2 绝:jue2 断:duan4 斩:zhan3 截:jie2 破:po4 裂:lie4 摧:cui1 折:zhe2 震:zhen4 撼:han4 雷:lei2 霆:ting2 霹:pi1 雳:li4 电:dian4 闪:shan3 驰:chi2 骋:cheng3 骤:zhou4 疾:ji2 迅:xun4 飒:sa4 爽:shuang3 凛:lin3 冽:lie4 炽:chi4 灼:zhuo2 炎:yan2 焰:yan4 燃:ran2 焚:fen2 烬:jin4 铁:tie3 钢:gang1 铜:tong2 锡:xi1 铸:zhu4 锻:duan4 淬:cui4 熔:rong2 钧:jun1 铮:zheng1 铿:keng1 锵:qiang1 戈:ge1 戎:rong2 征:zheng1 伐:fa2 讨:tao3 战:zhan4 斗:dou4 搏:bo2 击:ji1 守:shou3 御:yu4 固:gu4 坚:jian1 韧:ren4 磐:pan2 岳:yue4 镇:zhen4 压:ya1 撼:han4 峙:zhi4 屹:yi4 矗:chu4 巍:wei1 峻:jun4 峭:qiao4 险:xian3 凌:ling2 越:yue4 破:po4 晓:xiao3 暮:mu4 霜:shuang1 刃:ren4 凛:lin3 寒:han2 铁:tie3 血:xue4 骨:gu3 魄:po4 胆:dan3 勇:yong3 毅:yi4 恒:heng2 志:zhi4 昂:ang2 霄:xiao1 汉:han4 宇:yu3 宙:zhou4 苍:cang1 穹:qiong2 罡:gang1',
  },
  // wuxia 诡异 / 志怪 / 阴柔（eerie）
  {
    genres: ['wuxia', 'folk'],
    eras: ['youth', 'adult', 'elder'],
    g: 'n',
    pos: 'b',
    moods: ['eerie'],
    layer: 'rare',
    tokens:
      '幽:you1 冥:ming2 阴:yin1 暗:an4 晦:hui4 暝:ming2 昏:hun1 昏:hun1 夜:ye4 宵:xiao1 烬:jin4 灰:hui1 尘:chen2 枯:ku1 朽:xiu3 腐:fu3 残:can2 缺:que1 碎:sui4 断:duan4 离:li2 迷:mi2 惑:huo4 幻:huan4 魅:mei4 魇:yan3 魂:hun2 魄:po4 灵:ling2 影:ying3 踪:zong1 痕:hen2 迹:ji4 雾:wu4 霾:mai2 瘴:zhang4 烟:yan1 岚:lan2 露:lu4 霜:shuang1 寒:han2 冰:bing1 凛:lin3 鸦:ya1 鸮:xiao1 蝠:fu2 蛇:she2 蝎:xie1 蜈:wu2 蟾:chan2 蛛:zhu1 茧:jian3 蛾:e2 蝶:die2 萤:ying2 骨:gu3 骸:hai2 碑:bei1 冢:zhong3 墓:mu4 陵:ling2 坟:fen2 祠:ci2 庙:miao4 殿:dian4 观:guan4 寺:si4 庵:an1 钟:zhong1 磬:qing4 铃:ling2 铎:duo2 鼓:gu3 符:fu2 咒:zhou4 箓:lu4 篆:zhuan4 印:yin4 幡:fan1 伞:san3 灯:deng1 烛:zhu2 龛:kan1 炉:lu2 香:xiang1 烬:jin4 纸:zhi3 扎:za1 剪:jian3 绣:xiu4 染:ran3 漆:qi1 墨:mo4 砚:yan4 绛:jiang4 绯:fei1 殷:yan1 暗:an4 紫:zi3 黛:dai4 苍:cang1 铁:tie3 锈:xiu4 铜:tong2 镜:jing4 梳:shu1 钗:chai1 簪:zan1 匣:xia2 锁:suo3 钥:yao4 弦:xian2 丝:si1 线:xian4 结:jie2 缠:chan2 绕:rao4 垂:chui2 悬:xuan2 沉:chen2 溺:ni4 渊:yuan1 沼:zhao3 潭:tan2 井:jing3 巷:xiang4 弄:long4 廊:lang2 门:men2 窗:chuang1 檐:yan2 阶:jie1 苔:tai2 藓:xian3 葛:ge3 藤:teng2 槐:huai2 柳:liu3 椿:chun1 柏:bai3 棺:guan1 祭:ji4 祀:si4 祷:dao3 卜:bu3 筮:shi4 占:zhan1',
  },

  // ---- E. 民国 / 志怪复古（republic, 近代真实特征名用字） ----
  {
    genres: ['republic'],
    eras: ['youth', 'adult', 'elder'],
    g: 'm',
    pos: 'b',
    moods: ['everyday', 'scholar'],
    layer: 'common',
    tokens:
      '怀:huai2 庭:ting2 钦:qin1 鹤:he4 慎:shen4 敬:jing4 承:cheng2 启:qi3 绪:xu4 章:zhang1 卿:qing1 铭:ming2 钧:jun1 铎:duo2 衡:heng2 枢:shu1 振:zhen4 邦:bang1 复:fu4 济:ji4 允:yun3 仲:zhong4 伯:bo2 季:ji4 叔:shu1 孟:meng4 秉:bing3 敬:jing4 肃:su4 端:duan1 宪:xian4 政:zheng4 治:zhi4 熙:xi1 康:kang1 祺:qi2 祥:xiang2 瑞:rui4 祯:zhen1 禄:lu4 寿:shou4 龄:ling2 延:yan2 年:nian2 松:song1 柏:bai3 梧:wu2 桐:tong2 椿:chun1 萱:xuan1 桂:gui4 兰:lan2 芝:zhi1 庭:ting2 荫:yin4 耀:yao4 显:xian3 彰:zhang1 耀:yao4 祖:zu3 宗:zong1 耀:yao4 培:pei2 基:ji1 增:zeng1 墀:chi2 堂:tang2 垣:yuan2 墉:yong1 铸:zhu4 镕:rong2 镕:rong2 锡:xi1 鉴:jian4 锟:kun1 铿:keng1 钲:zheng1 钟:zhong1 镜:jing4 铎:duo2 渊:yuan1 澄:cheng2 涵:han2 泽:ze2 源:yuan2 润:run4 沛:pei4 湛:zhan4 沧:cang1 溟:ming2 瀚:han4 瀛:ying2 浚:jun4 济:ji4 涛:tao1 潮:chao2 涌:yong3 泉:quan2 溥:pu3 博:bo2 硕:shuo4 彦:yan4 儒:ru2 绅:shen1 贤:xian2 哲:zhe2 良:liang2 诚:cheng2 信:xin4 忠:zhong1 义:yi4 烈:lie4 勇:yong3 毅:yi4 刚:gang1 强:qiang2 毅:yi4 敏:min3 捷:jie2 健:jian4 康:kang1 泰:tai4 安:an1 宁:ning2 静:jing4 默:mo4 远:yuan3 达:da2 通:tong1 适:shi4 志:zhi4 明:ming2',
  },
  {
    genres: ['republic'],
    eras: ['youth', 'adult', 'elder'],
    g: 'f',
    pos: 'b',
    moods: ['everyday', 'scholar'],
    layer: 'common',
    tokens:
      '婉:wan3 佩:pei4 芸:yun2 芷:zhi3 贞:zhen1 娴:xian2 筠:yun2 蕙:hui4 淑:shu1 苓:ling2 曼:man4 菁:jing1 令:ling4 昭:zhao1 素:su4 锦:jin3 裳:shang1 莺:ying1 黛:dai4 霏:fei1 漪:yi1 蘅:heng2 兰:lan2 芳:fang1 芬:fen1 芝:zhi1 薇:wei1 蔷:qiang2 蕾:lei3 蔻:kou4 蕙:hui4 荃:quan2 茹:ru2 茵:yin1 茗:ming2 茉:mo4 莉:li4 珊:shan1 琳:lin2 瑶:yao2 瑾:jin3 瑜:yu2 瑛:ying1 琼:qiong2 璇:xuan2 珠:zhu1 玉:yu4 碧:bi4 翠:cui4 纹:wen2 绮:qi3 绣:xiu4 绫:ling2 纱:sha1 纨:wan2 绸:chou2 缎:duan4 霞:xia2 霓:ni2 露:lu4 霜:shuang1 雪:xue3 梅:mei2 菊:ju2 莲:lian2 荷:he2 桂:gui4 杏:xing4 桃:tao2 棠:tang2 柳:liu3 燕:yan4 鸿:hong2 雁:yan4 莺:ying1 鹂:li2 蝶:die2 凤:feng4 鸾:luan2 鹤:he4 琴:qin2 瑟:se4 棋:qi2 书:shu1 画:hua4 诗:shi1 词:ci2 韵:yun4 音:yin1 歌:ge1 咏:yong3 诵:song4 妙:miao4 巧:qiao3 慧:hui4 颖:ying3 敏:min3 捷:jie2 灵:ling2 秀:xiu4 端:duan1 庄:zhuang1 恭:gong1 敬:jing4 慈:ci2 善:shan4 温:wen1 柔:rou2 和:he2 顺:shun4 恬:tian2 静:jing4 幽:you1 雅:ya3 洁:jie2 净:jing4 清:qing1 澄:cheng2 明:ming2 朗:lang3 晴:qing2 暖:nuan3 晖:hui1 昭:zhao1 曙:shu3 曦:xi1',
  },

  // ---- F. 架空 / 轻异域 · 伪中式（pseudo_east） ----
  {
    genres: ['pseudo_east'],
    eras: ['youth', 'adult'],
    g: 'n',
    pos: 'b',
    moods: ['everyday', 'aloof', 'scholar'],
    layer: 'literary',
    tokens:
      '洛:luo4 伊:yi1 柯:ke1 维:wei2 安:an1 米:mi3 苏:su1 莱:lai2 兰:lan2 斯:si1 宁:ning2 诺:nuo4 澜:lan2 格:ge2 希:xi1 微:wei1 夏:xia4 尔:er3 恩:en1 塞:sai1 迦:jia1 南:nan2 弥:mi2 沉:chen2 昼:zhou4 澄:cheng2 渡:du4 泊:bo2 见:jian4 闻:wen2 野:ye3 知:zhi1 晏:yan4 陆:lu4 离:li2 和:he2 澈:che4 汀:ting1 屿:yu3 岚:lan2 栖:qi1 鸣:ming2 辞:ci2 遥:yao2 序:xu4 昭:zhao1 晏:yan4 照:zhao4 影:ying3 昼:zhou4 宵:xiao1 晦:hui4 朔:shuo4 霁:ji4 霏:fei1 雾:wu4 烟:yan1 汐:xi1 潮:chao2 渊:yuan1 浔:xun2 洄:hui2 沧:cang1 溟:ming2 琉:liu2 璃:li2 琥:hu3 珀:po4 翡:fei3 翠:cui4 玛:ma3 瑙:nao3 瑟:se4 琴:qin2 笙:sheng1 笛:di2 弦:xian2 音:yin1 律:lv4 调:diao4 绯:fei1 绛:jiang4 赭:zhe3 苍:cang1 黛:dai4 靛:dian4 素:su4 霜:shuang1 凛:lin3 冽:lie4 焰:yan4 烬:jin4 灰:hui1 尘:chen2 砂:sha1 砾:li4 矿:kuang4 晶:jing1 髓:sui3 羽:yu3 翼:yi4 鳞:lin2 角:jiao3 翎:ling2 冠:guan1 冕:mian3 铎:duo2 铃:ling2 钟:zhong1 镜:jing4 漏:lou4 刻:ke4 针:zhen1 盘:pan2 轨:gui3 枢:shu1 楔:xie1 铭:ming2 印:yin4 契:qi4 盟:meng2 誓:shi4 诺:nuo4 祈:qi2 颂:song4 谣:yao2 诗:shi1 歌:ge1 赋:fu4 叙:xu4 记:ji4 录:lu4 卷:juan4 册:ce4 扉:fei1',
  },

  // ---- G. 民俗 / 冷朴乡土 / 江湖底色（folk） ----
  {
    genres: ['folk'],
    eras: ['adult', 'elder', 'youth'],
    g: 'm',
    pos: 'b',
    moods: ['everyday', 'eerie'],
    layer: 'common',
    tokens:
      '栓:shuan1 柱:zhu4 根:gen1 虎:hu3 彪:biao1 铁:tie3 铜:tong2 岭:ling3 峰:feng1 坡:po1 梁:liang2 泉:quan2 井:jing3 顺:shun4 福:fu2 禄:lu4 寿:shou4 财:cai2 旺:wang4 发:fa1 喜:xi3 安:an1 康:kang1 平:ping2 满:man3 丰:feng1 仓:cang1 粮:liang2 谷:gu3 麦:mai4 稻:dao4 桑:sang1 槐:huai2 榆:yu2 柳:liu3 杨:yang2 柏:bai3 松:song1 椿:chun1 石:shi2 山:shan1 河:he2 江:jiang1 林:lin2 生:sheng1 贵:gui4 富:fu4 长:chang2 庆:qing4 祥:xiang2 守:shou3 义:yi4 仁:ren2 忠:zhong1 厚:hou4 德:de2 有:you3 成:cheng2 荣:rong2 华:hua2 永:yong3 昌:chang1',
  },
  {
    genres: ['folk'],
    eras: ['adult', 'elder', 'youth'],
    g: 'f',
    pos: 'b',
    moods: ['everyday', 'eerie'],
    layer: 'common',
    tokens:
      '翠:cui4 桂:gui4 莲:lian2 荷:he2 菊:ju2 兰:lan2 梅:mei2 芳:fang1 芬:fen1 秀:xiu4 珍:zhen1 珠:zhu1 玉:yu4 银:yin2 金:jin1 彩:cai3 霞:xia2 霜:shuang1 雪:xue3 露:lu4 杏:xing4 桃:tao2 梨:li2 枣:zao3 穗:sui4 苗:miao2 麦:mai4 芝:zhi1 芸:yun2 芹:qin2 萍:ping2 蓉:rong2 巧:qiao3 慧:hui4 顺:shun4 喜:xi3 福:fu2 枝:zhi1 花:hua1 春:chun1 夏:xia4 秋:qiu1 冬:dong1 月:yue4 红:hong2 素:su4 净:jing4 淑:shu1 贞:zhen1 凤:feng4 燕:yan4 莺:ying1 灵:ling2 莹:ying2',
  },

  // ---- H. 扩展典籍雅字池（精选《诗经》《楚辞》《唐诗宋词》体面耐看汉字，确保全库去重 >= 1,650 且零噪音） ----
  {
    genres: ['wuxia', 'republic'],
    eras: ['youth', 'adult', 'elder'],
    g: 'n',
    pos: 'b',
    moods: ['scholar', 'aloof'],
    layer: 'rare',
    core: false,
    tokens:
      '旻:min2 昀:yun2 昂:ang2 昕:xin1 昙:tan2 昭:zhao1 昱:yu4 昶:chang3 昼:zhou4 显:xian3 晁:chao2 晋:jin4 晏:yan4 晓:xiao3 晟:sheng4 晖:hui1 晗:han2 晤:wu4 晦:hui4 晨:chen2 普:pu3 景:jing3 晰:xi1 晴:qing2 晶:jing1 智:zhi4 暄:xuan1 暇:xia2 暖:nuan3 暝:ming2 暮:mu4 曙:shu3 曜:yao4 曦:xi1 暾:tun1 朗:lang3 望:wang4 朔:shuo4 朝:chao2 朦:meng2 胧:long2 珩:heng2 珏:jue2 琰:yan3 琬:wan3 琛:chen1 琚:ju1 琨:kun1 瑜:yu2 璋:zhang1 璨:can4 璟:jing3 璇:xuan2 瑾:jin3 璐:lu4 璎:ying1 瓒:zan4 琪:qi2 琳:lin2 瑶:yao2 琼:qiong2 瑞:rui4 瑟:se4 瑛:ying1 璞:pu2 璧:bi4 琢:zhuo2 琦:qi2 琥:hu3 珀:po4 玖:jiu3 环:huan2 汀:ting1 汐:xi1 沅:yuan2 沐:mu4 沧:cang1 沨:feng1 沫:mo4 泓:hong2 洌:lie4 洛:luo4 洵:xun2 津:jin1 浔:xun2 浣:huan4 浦:pu3 浩:hao4 浪:lang4 浮:fu2 海:hai3 涅:nie4 涯:ya2 涵:han2 淀:dian4 渊:yuan1 淑:shu1 淳:chun2 淮:huai2 淼:miao3 清:qing1 渝:yu2 渡:du4 渤:bo2 温:wen1 湘:xiang1 湛:zhan4 湄:mei2 湍:tuan1 湉:tian2 源:yuan2 溯:su4 溪:xi1 溶:rong2 溟:ming2 漪:yi1 漫:man4 潇:xiao1 澈:che4 澜:lan2 澄:cheng2 瀚:han4 瀛:ying2 灏:hao4 蔚:wei4 苓:ling2 茗:ming2 茴:hui2 荃:quan2 莞:wan3 莘:shen1 菁:jing1 菡:han4 萏:dan4 菱:ling2 萌:meng2 萍:ping2 落:luo4 萱:xuan1 葶:ting2 葵:kui2 蒂:di4 蒲:pu2 蓁:zhen1 蓉:rong2 蓓:bei4 蓝:lan2 蓬:peng2 蓼:liao3 蔓:man4 蕙:hui4 蕤:rui2 蕊:rui3 薇:wei1 薰:xun1 蘅:heng2 藻:zao3 兰:lan2 析:xi1 枕:zhen3 枚:mei2 枝:zhi1 枢:shu1 枫:feng1 柔:rou2 柯:ke1 柳:liu3 栈:zhan4 栋:dong4 栩:xu3 桂:gui4 桃:tao2 桉:an1 桐:tong2 桑:sang1 桓:huan2 桥:qiao2 桦:hua4 桧:gui4 桢:zhen1 梦:meng4 梧:wu2 梢:shao1 梵:fan4 棂:ling2 梓:zi3 梨:li2 棋:qi2 棕:zong1 棠:tang2 棣:di4 椿:chun1 楠:nan2 楷:kai3 楫:ji2 楹:ying2 榆:yu2 榕:rong2 榛:zhen1 荣:rong2 榴:liu2 樱:ying1 槿:jin3 橙:cheng2 樵:qiao2 樽:zun1 樾:yue4 檀:tan2 檐:yan2 郁:yu4 岚:lan2 岩:yan2 岳:yue4 岑:cen2 岭:ling3 岫:xiu4 峰:feng1 峻:jun4 崇:chong2 崖:ya2 崎:qi2 昆:kun1 屿:yu3 嵩:song1 巍:wei1 峦:luan2 岐:qi2 峥:zheng1 嵘:rong2 岱:dai4 峙:zhi4 屹:yi4 矗:chu4 峭:qiao4 帷:wei2 帆:fan1 帛:bo2 廊:lang2 庭:ting2 庐:lu2 序:xu4 延:yan2 廷:ting2 弘:hong2 弥:mi2 弦:xian2 彦:yan4 彤:tong2 彩:cai3 彰:zhang1 影:ying3 彻:che4 征:zheng1 律:lv4 循:xun2 微:wei1 德:de2 徽:hui1 恒:heng2 恕:shu4 恬:tian2 恭:gong1 惟:wei2 惠:hui4 惜:xi1 慕:mu4 慧:hui4 慰:wei4 慎:shen4 慈:ci2 愈:yu4 意:yi4 忱:chen2 忻:xin1 怀:huai2 思:si1 悠:you1 悦:yue4 悟:wu4 醒:xing3 觉:jue2 省:xing3 扬:yang2 承:cheng2 振:zhen4 拓:tuo4 择:ze2 拱:gong3 挺:ting3 抚:fu3 敬:jing4 斋:zhai1 斐:fei3 斯:si1 新:xin1 旋:xuan2 旌:jing1 旗:qi2 旦:dan4 旷:kuang4 旭:xu4 昌:chang1 明:ming2 映:ying4 春:chun1 易:yi4 昔:xi1 纬:wei3 纯:chun2 纳:na4 纵:zong4 纹:wen2 织:zhi1 经:jing1 绘:hui4 继:ji4 绩:ji4 绪:xu4 续:xu4 维:wei2 绵:mian2 综:zong1 缓:huan3 缘:yuan2 缨:ying1 翠:cui4 翰:han4 翼:yi4 耀:yao4 耕:geng1 耘:yun2 聆:ling2 聪:cong1 联:lian2 肃:su4 肇:zhao4 致:zhi4 臻:zhen1 舟:zhou1 航:hang2 良:liang2 艺:yi4 节:jie2 芝:zhi1 芦:lu2 芳:fang1 芷:zhi3 苍:cang1 苇:wei3 苑:yuan4 苒:ran3 若:ruo4 英:ying1 茂:mao4 范:fan4 茅:mao2 茵:yin1 荣:rong2 荷:he2 莎:sha1 莫:mo4 莲:lian2 莹:ying2 莺:ying1 菁:jing1 菊:ju2 菲:fei1 蕴:yun4 蕾:lei3 薇:wei1 藏:zang4 谦:qian1 谨:jin3 谱:pu3 诚:cheng2 诺:nuo4 诗:shi1 词:ci2 赋:fu4 咏:yong3 诵:song4 叙:xu4 谈:tan2 谊:yi4 谋:mou2 略:lue4 鉴:jian4 衡:heng2 钧:jun1 铭:ming2 钦:qin1 锐:rui4 锋:feng1 镇:zhen4 铸:zhu4 镜:jing4 铎:duo2 铃:ling2 银:yin2 锦:jin3 锡:xi1 钢:gang1 钟:zhong1 铁:tie3 雯:wen2 霏:fei1 霁:ji4 霄:xiao1 震:zhen4 霖:lin2 霜:shuang1 霞:xia2 露:lu4 青:qing1 静:jing4 靖:jing4 音:yin1 韶:shao2 韵:yun4 顾:gu4 风:feng1 飞:fei1 飒:sa4 飘:piao1 香:xiang1 馨:xin1 驰:chi2 驱:qu1 驻:zhu4 驾:jia4 驿:yi4 骏:jun4 骐:qi2 腾:teng2 鸿:hong2 鹤:he4 鹿:lu4 鹏:peng2 鹰:ying1 鲸:jing1 鲤:li3 鹭:lu4 鸥:ou1 雁:yan4 鹊:que4 鸾:luan2 凰:huang2 麟:lin2 凤:feng4 鸣:ming2 黎:li2 默:mo4 鼎:ding3 齐:qi2 龙:long2',
  },
  // ---- I. 补充现代与古风常用耐看汉字池（确保总量 >= 1,650 去重零噪音） ----
  {
    genres: ['modern', 'republic'],
    eras: ['youth', 'adult', 'elder'],
    g: 'n',
    pos: 'b',
    moods: ['everyday', 'scholar'],
    layer: 'common',
    core: false,
    tokens:
      '亭:ting2 伦:lun2 伯:bo2 伴:ban4 佑:you4 佳:jia1 侃:kan3 依:yi1 俊:jun4 修:xiu1 健:jian4 仪:yi2 儒:ru2 冀:ji4 凯:kai3 凭:ping2 凤:feng4 函:han2 创:chuang4 匀:yun2 勤:qin2 升:sheng1 卉:hui4 卓:zhuo2 协:xie2 博:bo2 卿:qing1 厚:hou4 友:you3 叙:xu4 叔:shu1 启:qi3 周:zhou1 品:pin3 哲:zhe2 商:shang1 善:shan4 喜:xi3 喻:yu4 嘉:jia1 圣:sheng4 均:jun1 培:pei2 基:ji1 堂:tang2 坚:jian1 城:cheng2 境:jing4 增:zeng1 复:fu4 夏:xia4 夙:su4 央:yang1 奇:qi2 奋:fen4 奎:kui2 奏:zou4 契:qi4 宇:yu3 守:shou3 宏:hong2 宗:zong1 宙:zhou4 定:ding4 宜:yi2 宝:bao3 实:shi2 宣:xuan1 宽:kuan1 宾:bin1 寄:ji4 密:mi4 富:fu4 寰:huan2 尊:zun1 寻:xun2 尚:shang4 尧:yao2 展:zhan3 岁:sui4 帆:fan1 师:shi1 希:xi1 干:gan1 幼:you4 广:guang3 庆:qing4 度:du4 庭:ting2 康:kang1 廉:lian2 延:yan2 建:jian4 弘:hong2 弥:mi2 弦:xian2 彦:yan4 彩:cai3 彪:biao1 彬:bin1 彭:peng2 彰:zhang1 影:ying3 征:zheng1 律:lv4 徐:xu2 御:yu4 循:xun2 徽:hui1 志:zhi4 忠:zhong1 忱:chen2 怀:huai2 思:si1 恒:heng2 恕:shu4 恬:tian2 恭:gong1 悠:you1 悦:yue4 惜:xi1 惠:hui4 惟:wei2 情:qing2 意:yi4 慈:ci2 慎:shen4 慰:wei4 慕:mu4 慧:hui4 才:cai2 承:cheng2 扬:yang2 拓:tuo4 振:zhen4 捷:jie2 援:yuan2 敏:min3 敦:dun1 敬:jing4 斋:zhai1 斯:si1 新:xin1 方:fang1 施:shi1 旋:xuan2 旌:jing1 旭:xu4 时:shi2 旷:kuang4 旺:wang4 昂:ang2 昆:kun1 昌:chang1 明:ming2 易:yi4 昕:xin1 映:ying4 春:chun1 昭:zhao1 昼:zhou4 显:xian3 晋:jin4 晏:yan4 晓:xiao3 晟:sheng4 晚:wan3 晨:chen2 景:jing3 晰:xi1 晴:qing2 晶:jing1 智:zhi4 暄:xuan1 暖:nuan3 曙:shu3 曜:yao4 曦:xi1 曼:man4 朗:lang3 望:wang4 朝:chao2 期:qi1 朱:zhu1 朴:pu3 权:quan2 杉:shan1 材:cai2 杜:du4 林:lin2 枝:zhi1 枢:shu1 枫:feng1 柏:bai3 柔:rou2 柯:ke1 柳:liu3 标:biao1 栋:dong4 栖:qi1 格:ge2 桂:gui4 桃:tao2 桑:sang1 桥:qiao2 梁:liang2 梅:mei2 梓:zi3 梨:li2 梧:wu2 棋:qi2 森:sen1 植:zhi2 楚:chu3 楠:nan2 楷:kai3 正:zheng4 步:bu4 武:wu3 归:gui1 殷:yin1 毅:yi4 毕:bi4 永:yong3 汇:hui4 汐:xi1 汝:ru3 江:jiang1 池:chi2 沛:pei4 沧:cang1 沉:chen2 泽:ze2 河:he2 治:zhi4 泉:quan2 泊:bo2 泓:hong2 泰:tai4 洁:jie2 洋:yang2 津:jin1 洪:hong2 洲:zhou1 洵:xun2 流:liu2 浅:qian3 济:ji4 浩:hao4 浪:lang4 海:hai3 涛:tao1 润:run4 涌:yong3 涵:han2 渊:yuan1 淡:dan4 净:jing4 凌:ling2 深:shen1 淳:chun2 清:qing1 渔:yu2 渡:du4 温:wen1 游:you2 湖:hu2 湘:xiang1 湛:zhan4 源:yuan2 溪:xi1 溯:su4 滨:bin1 满:man3 漫:man4 潜:qian2 潮:chao2 澎:peng2 澄:cheng2 澈:che4 澜:lan2 瀚:han4 瀛:ying2 灿:can4 炎:yan2 炫:xuan4 炽:chi4 烈:lie4 焕:huan4 焰:yan4 然:ran2 照:zhao4 煜:yu4 熙:xi1 燃:ran2 爵:jue2 爽:shuang3 牧:mu4 玖:jiu3 环:huan2 玲:ling2 珊:shan1 珍:zhen1 理:li3 琉:liu2 琢:zhuo2 琥:hu3 琦:qi2 琪:qi2 琳:lin2 琴:qin2 琼:qiong2 瑞:rui4 瑟:se4 瑶:yao2 瑾:jin3 璇:xuan2 璋:zhang1 璞:pu2 璧:bi4 甜:tian2 生:sheng1 申:shen1 畅:chang4 登:deng1 白:bai2 皎:jiao3 盈:ying2 益:yi4 盎:ang4 盛:sheng4 盟:meng2 眉:mei2 盼:pan4 真:zhen1 眸:mou2 瞳:tong2 知:zhi1 矩:ju3 研:yan2 砺:li4 硕:shuo4 砚:yan4 磐:pan2 礼:li3 祈:qi2 祖:zu3 祝:zhu4 神:shen2 祥:xiang2 禅:chan2 禀:bing3 禄:lu4 福:fu2 秀:xiu4 秉:bing3 秋:qiu1 科:ke1 秩:zhi4 程:cheng2 稀:xi1 稚:zhi4 稳:wen3 稻:dao4 稼:jia4 穆:mu4 穹:qiong2 章:zhang1 端:duan1 竹:zhu2 笔:bi3 笙:sheng1 笛:di2 策:ce4 简:jian3 筝:zheng1 箫:xiao1 筹:chou2 素:su4 紫:zi3 繁:fan2 约:yue1 纪:ji4 纬:wei3 纯:chun2 纱:sha1 纳:na4 纹:wen2 经:jing1 绘:hui4 继:ji4 绪:xu4 维:wei2 绵:mian2 缘:yuan2 缨:ying1 群:qun2 羽:yu3 翔:xiang2 翠:cui4 翰:han4 翼:yi4 耀:yao4 耕:geng1 聆:ling2 闻:wen2 聪:cong1 联:lian2 肃:su4 肇:zhao4 育:yu4 胜:sheng4 腾:teng2 致:zhi4 臻:zhen1 舟:zhou1 航:hang2 良:liang2 艺:yi4 节:jie2 芝:zhi1 芳:fang1 芷:zhi3 苍:cang1 苑:yuan4 苒:ran3 若:ruo4 英:ying1 茂:mao4 范:fan4 茵:yin1 荣:rong2 荷:he2 莎:sha1 莲:lian2 莹:ying2 莺:ying1 菁:jing1 菊:ju2 菲:fei1 萌:meng2 萍:ping2 菱:ling2 萧:xiao1 萱:xuan1 葵:kui2 蓝:lan2 蕊:rui3 蕴:yun4 蕾:lei3 薇:wei1 蝶:die2 衡:heng2 观:guan1 规:gui1 觉:jue2 言:yan2 誉:yu4 记:ji4 诗:shi1 诚:cheng2 详:xiang2 语:yu3 诵:song4 诺:nuo4 谊:yi4 谋:mou2 谦:qian1 谨:jin3 谷:gu3 豪:hao2 贞:zhen1 贤:xian2 质:zhi4 贵:gui4 贺:he4 资:zi1 赏:shang3 赛:sai4 赢:ying2 超:chao1 越:yue4 跃:yue4 轨:gui3 轩:xuan1 轻:qing1 载:zai3 辉:hui1 辰:chen2 达:da2 迎:ying2 远:yuan3 连:lian2 适:shi4 逸:yi4 遇:yu4 道:dao4 遥:yao2 郎:lang2 郁:yu4 采:cai3 鉴:jian4 钟:zhong1 钦:qin1 钧:jun1 铁:tie3 铃:ling2 银:yin2 铸:zhu4 锋:feng1 锐:rui4 锦:jin3 镇:zhen4 镜:jing4 阁:ge2 阳:yang2 陆:lu4 陈:chen2 陶:tao2 雅:ya3 雨:yu3 雪:xue3 雯:wen2 零:ling2 雷:lei2 霄:xiao1 震:zhen4 霜:shuang1 霞:xia2 露:lu4 青:qing1 静:jing4 靖:jing4 音:yin1 韵:yun4 页:ye4 顺:shun4 顾:gu4 颜:yan2 风:feng1 飒:sa4 飞:fei1 香:xiang1 馨:xin1 驰:chi2 骏:jun4 骐:qi2 鸿:hong2 鹊:que4 鹏:peng2 鹤:he4 鹿:lu4 黎:li2 黑:hei1 默:mo4 鼎:ding3 齐:qi2 龙:long2',
  },
  // ---- J. 典籍常见雅致植物/器物/天象/品德/地貌单字（纯洁无噪音扩展） ----
  {
    genres: ['wuxia', 'pseudo_east', 'modern'],
    eras: ['youth', 'adult'],
    g: 'n',
    pos: 'b',
    moods: ['everyday', 'scholar', 'aloof'],
    layer: 'literary',
    core: false,
    tokens:
      '仞:ren4 仝:tong2 仪:yi2 仰:yang3 仲:zhong4 任:ren4 伉:kang4 伊:yi1 仿:fang3 企:qi3 优:you1 传:chuan2 伫:zhu4 伶:ling2 侃:kan3 侪:chai2 俣:yu3 俭:jian3 倩:qian4 倾:qing1 偊:yu3 偳:tuan1 儒:ru2 允:yun3 元:yuan2 充:chong1 克:ke4 全:quan2 兴:xing1 凛:lin3 几:ji3 凯:kai3 函:han2 冽:lie4 冶:ye3 冷:leng3 净:jing4 凝:ning2 刚:gang1 剑:jian4 功:gong1 励:li4 劲:jing4 勋:xun1 化:hua4 匀:yun2 博:bo2 协:xie2 卿:qing1 参:can1 咏:yong3 唯:wei2 唤:huan4 啸:xiao4 嗣:si4 园:yuan2 圃:pu3 图:tu2 圆:yuan2 坤:kun1 垣:yuan2 垦:ken3 城:cheng2 垠:yin2 培:pei2 堇:jin3 堪:kan1 尧:yao2 塘:tang2 墨:mo4 增:zeng1 复:fu4 契:qi4 奕:yi4 妍:yan2 妙:miao4 姿:zi1 娓:wei3 婧:jing4 媛:yuan2 嫣:yan1 婉:wan3 娴:xian2 婷:ting2 婵:chan2 娇:jiao1 姝:shu1 姣:jiao1 娉:ping1 娜:na4 娟:juan1 娥:e2 娆:rao2 娃:wa2 姑:gu1 姊:zi3 妃:fei1 妤:yu2 妍:yan2 妲:da2 宛:wan3 宜:yi2 宙:zhou4 实:shi2 宠:chong3 宸:chen2 容:rong2 宽:kuan1 宾:bin1 宿:su4 寂:ji4 寓:yu4 寒:han2 寻:xun2 封:feng1 尊:zun1 少:shao4 尔:er3 岑:cen2 岚:lan2 岗:gang3 岛:dao3 岩:yan2 岳:yue4 岸:an4 峡:xia2 峭:qiao4 峰:feng1 峻:jun4 崇:chong2 崎:qi2 崖:ya2 崭:zhan3 嶙:lin2 巍:wei1 州:zhou1 巡:xun2 师:shi1 希:xi1 帝:di4 幕:mu4 幻:huan4 幽:you1 广:guang3 庄:zhuang1 庆:qing4 序:xu4 廉:lian2 廊:lang2 廷:ting2 延:yan2 建:jian4 弘:hong2 弥:mi2 弦:xian2 弧:hu2 彦:yan4 彩:cai3 彬:bin1 彭:peng2 彰:zhang1 影:ying3 律:lv4 徐:xu2 徒:tu2 御:yu4 循:xun2 徽:hui1 志:zhi4 忱:chen2 怀:huai2 念:nian4 态:tai4 恒:heng2 恕:shu4 恬:tian2 恭:gong1 悠:you1 悟:wu4 悦:yue4 惜:xi1 惠:hui4 惟:wei2 情:qing2 意:yi4 慈:ci2 慎:shen4 慰:wei4 慕:mu4 慧:hui4 慨:kai3 戚:qi1 戟:ji3 承:cheng2 扬:yang2 扶:fu2 拂:fu2 拓:tuo4 振:zhen4 捷:jie2 掌:zhang3 探:tan4 援:yuan2 揽:lan3 攀:pan1 敏:min3 敬:jing4 敦:dun1 斐:fei3 斯:si1 新:xin1 施:shi1 旋:xuan2 旌:jing1 旗:qi2 旦:dan4 旭:xu4 旷:kuang4 旺:wang4 昂:ang2 昆:kun1 昌:chang1 明:ming2 昕:xin1 映:ying4 春:chun1 昭:zhao1 昱:yu4 晁:chao2 晃:huang3 晋:jin4 晏:yan4 晓:xiao3 晟:sheng4 晚:wan3 晨:chen2 普:pu3 景:jing3 晰:xi1 晴:qing2 晶:jing1 智:zhi4 暄:xuan1 暇:xia2 暖:nuan3 暮:mu4 曙:shu3 曜:yao4 曦:xi1 朗:lang3 望:wang4 朔:shuo4 朝:chao2 朦:meng2 胧:long2 朵:duo3 机:ji1 权:quan2 杉:shan1 杏:xing4 村:cun1 杜:du4 极:ji2 林:lin2 果:guo3 枝:zhi1 枢:shu1 枫:feng1 柏:bai3 柔:rou2 柯:ke1 柳:liu3 标:biao1 栋:dong4 栖:qi1 格:ge2 桂:gui4 桃:tao2 桑:sang1 桥:qiao2 梁:liang2 梅:mei2 梓:zi3 梨:li2 梯:ti1 梧:wu2 棋:qi2 森:sen1 棱:leng2 植:zhi2 楚:chu3 楠:nan2 楷:kai3 歌:ge1 止:zhi3 正:zheng4 步:bu4 武:wu3 归:gui1 殷:yin1 毅:yi4 永:yong3 求:qiu2 汉:han4 汇:hui4 汐:xi1 汝:ru3 江:jiang1 池:chi2 汤:tang1 汪:wang1 沛:pei4 沧:cang1 沉:chen2 沙:sha1 泽:ze2 河:he2 治:zhi4 泉:quan2 泊:bo2 泓:hong2 泰:tai4 洁:jie2 洋:yang2 津:jin1 洪:hong2 洲:zhou1 洵:xun2 流:liu2 浅:qian3 浆:jiang1 济:ji4 浏:liu2 浩:hao4 浪:lang4 浮:fu2 海:hai3 涛:tao1 润:run4 涉:she4 涌:yong3 涯:ya2 涵:han2 渊:yuan1 淡:dan4 净:jing4 凌:ling2 深:shen1 淳:chun2 清:qing1 渔:yu2 渡:du4 温:wen1 港:gang3 游:you2 湖:hu2 湘:xiang1 湛:zhan4 源:yuan2 溪:xi1 溯:su4 滨:bin1 满:man3 漠:mo4 漫:man4 演:yan3 漱:shu4 潜:qian2 潮:chao2 澎:peng2 澄:cheng2 澈:che4 澜:lan2 瀚:han4 瀛:ying2 灿:can4 炎:yan2 炫:xuan4 炽:chi4 烈:lie4 焕:huan4 焰:yan4 然:ran2 照:zhao4 煜:yu4 熙:xi1 燃:ran2 爵:jue2 爽:shuang3 牧:mu4 犀:xi1 独:du2 狮:shi1 猎:lie4 献:xian4 玄:xuan2 玖:jiu3 玛:ma3 环:huan2 玲:ling2 珊:shan1 珍:zhen1 理:li3 琉:liu2 琢:zhuo2 琥:hu3 琦:qi2 琪:qi2 琳:lin2 琴:qin2 琶:pa2 琼:qiong2 瑞:rui4 瑟:se4 瑶:yao2 瑾:jin3 璇:xuan2 璋:zhang1 璞:pu2 璧:bi4 甜:tian2 申:shen1 畅:chang4 登:deng1 白:bai2 百:bai3 皎:jiao3 盈:ying2 益:yi4 盎:ang4 盛:sheng4 盟:meng2 眉:mei2 省:xing3 相:xiang1 盼:pan4 盾:dun4 真:zhen1 眷:juan4 眺:tiao4 眸:mou2 瞳:tong2 瞻:zhan1 矢:shi3 知:zhi1 矩:ju3 研:yan2 砺:li4 硕:shuo4 砚:yan4 磐:pan2 礼:li3 祈:qi2 祖:zu3 祝:zhu4 神:shen2 祥:xiang2 禅:chan2 禀:bing3 禄:lu4 福:fu2 秀:xiu4 秉:bing3 秋:qiu1 科:ke1 秘:mi4 秦:qin2 秩:zhi4 程:cheng2 稀:xi1 稚:zhi4 稳:wen3 稻:dao4 稼:jia4 穆:mu4 穹:qiong2 窗:chuang1 章:zhang1 端:duan1 竹:zhu2 笔:bi3 笙:sheng1 笛:di2 策:ce4 简:jian3 筝:zheng1 管:guan3 箫:xiao1 筹:chou2 素:su4 紫:zi3 繁:fan2 约:yue1 纪:ji4 纬:wei3 纯:chun2 纱:sha1 纳:na4 纹:wen2 经:jing1 绘:hui4 继:ji4 绪:xu4 维:wei2 绵:mian2 缘:yuan2 缨:ying1 群:qun2 羽:yu3 翔:xiang2 翘:qiao2 翠:cui4 翰:han4 翼:yi4 耀:yao4 耕:geng1 耘:yun2 聆:ling2 闻:wen2 聪:cong1 联:lian2 肃:su4 肇:zhao4 育:yu4 胜:sheng4 腾:teng2 致:zhi4 臻:zhen1 舟:zhou1 航:hang2 良:liang2 艺:yi4 节:jie2 芝:zhi1 芦:lu2 芳:fang1 芷:zhi3 苍:cang1 苇:wei3 苑:yuan4 苒:ran3 若:ruo4 英:ying1 茂:mao4 范:fan4 茅:mao2 茵:yin1 荣:rong2 荆:jing1 荷:he2 莎:sha1 莓:mei2 莫:mo4 莲:lian2 莹:ying2 莺:ying1 菁:jing1 菊:ju2 菲:fei1 萌:meng2 萍:ping2 菱:ling2 萧:xiao1 落:luo4 萱:xuan1 葵:kui2 蒙:meng2 蒲:pu2 蓝:lan2 暮:mu4 蕊:rui3 蕴:yun4 蕾:lei3 薇:wei1 藏:zang4 藤:teng2 虔:qian2 虚:xu1 蝶:die2 蝉:chan2 衡:heng2 观:guan1 规:gui1 觉:jue2 言:yan2 誉:yu4 诗:shi1 诚:cheng2 详:xiang2 语:yu3 诵:song4 诺:nuo4 谊:yi4 谋:mou2 谦:qian1 谨:jin3 谱:pu3 谷:gu3 豪:hao2 豹:bao4 贞:zhen1 贤:xian2 质:zhi4 贵:gui4 贺:he4 资:zi1 赏:shang3 赛:sai4 赢:ying2 超:chao1 越:yue4 跃:yue4 轨:gui3 轩:xuan1 轻:qing1 载:zai3 辉:hui1 辰:chen2 达:da2 迎:ying2 远:yuan3 连:lian2 适:shi4 逸:yi4 遇:yu4 道:dao4 遥:yao2 郎:lang2 郁:yu4 采:cai3 鉴:jian4 钟:zhong1 钦:qin1 钧:jun1 铁:tie3 铃:ling2 银:yin2 铸:zhu4 锋:feng1 锐:rui4 锦:jin3 镇:zhen4 镜:jing4 阁:ge2 阳:yang2 陆:lu4 陈:chen2 陶:tao2 雅:ya3 集:ji2 雕:diao1 雨:yu3 雪:xue3 雯:wen2 零:ling2 雷:lei2 雾:wu4 霄:xiao1 震:zhen4 霍:huo4 霜:shuang1 霞:xia2 露:lu4 青:qing1 静:jing4 靖:jing4 音:yin1 韵:yun4 顺:shun4 顾:gu4 颜:yan2 风:feng1 飒:sa4 飘:piao1 飞:fei1 香:xiang1 馨:xin1 驰:chi2 骏:jun4 骐:qi2 腾:teng2 鸿:hong2 鹊:que4 鹏:peng2 鹤:he4 鹰:ying1 鹿:lu4 黎:li2 黑:hei1 默:mo4 鼎:ding3 齐:qi2 龙:long2',
  },
  // ---- K. 精选可读玉石/山川/节气/人文雅字与常用名用字（零生僻偏旁，总池 >= 1,700） ----
  {
    genres: ['wuxia', 'republic', 'pseudo_east', 'modern'],
    eras: ['youth', 'adult', 'elder'],
    g: 'n',
    pos: 'b',
    moods: ['everyday', 'scholar', 'aloof'],
    layer: 'literary',
    core: false,
    tokens:
      '玥:yue4 玮:wei3 珂:ke1 珅:shen1 珈:jia1 珺:jun4 珉:min2 琅:lang2 琮:cong2 璜:huang2 玦:jue2 瑗:yuan4 璀:cui3 璠:fan2 璨:can4 璟:jing3 珑:long2 玳:dai4 玫:mei2 珣:xun2 瑄:xuan1 皑:ai2 皙:xi1 皖:wan3 睿:rui4 瞩:zhu3 瞰:kan4 磬:qing4 礁:jiao1 铿:keng1 锵:qiang1 铮:zheng1 铖:cheng2 铂:bo2 銮:luan2 钰:yu4 铄:shuo4 钥:yao4 昴:mao3 轸:zhen3 亢:kang4 氐:di1 墟:xu1 涟:lian2 泓:hong2 淇:qi2 淋:lin2 淞:song1 烨:ye4 炜:wei3 炯:jiong3 绛:jiang4 靛:dian4 赭:zhe3 稷:ji4 濡:ru2 瀚:han4 灏:hao4 巽:xun4 坤:kun1 乾:qian2 艮:gen4 兑:dui4 坎:kan3 兆:zhao4 典:dian3 兹:zi1 兢:jing1 印:yin4 凡:fan2 沪:hu4 含:han2 名:ming2 久:jiu3 添:tian1 绍:shao4 始:shi3 训:xun4 贻:yi2 愉:yu2 愿:yuan4 滋:zi1 丙:bing3 乙:yi3 壬:ren2 癸:gui3 庚:geng1 寅:yin2 巳:si4 蜀:shu3 闽:min3 赣:gan4 鄂:e4 豫:yu4 滇:dian1 黔:qian2 陇:long3 陕:shan3 甘:gan1 澳:ao4 婺:wu4 汴:bian4 邺:ye4 镐:hao4 郢:ying3 襄:xiang1 兖:yan3 郸:dan1 邯:han2 渭:wei4 泾:jing1 汾:fen2 泗:si4 沂:yi2 淄:zi1 潍:wei2 莱:lai2 澧:li3 鄱:po2 邕:yong1 洱:er3 岷:min2 沱:tuo2 涪:fu2 羌:qiang1 峨:e2 煌:huang2 峪:yu4 夷:yi2 崂:lao2 岬:jia3 岘:xian4 岚:lan2 崛:jue2 嶂:zhang4 邦:bang1 备:bei4 贝:bei4 本:ben3 兵:bing1 财:cai2 臣:chen2 呈:cheng2 存:cun2 戴:dai4 东:dong1 多:duo1 恩:en1 伏:fu2 辅:fu3 傅:fu4 冈:gang1 高:gao1 耕:geng1 耿:geng3 宫:gong1 龚:gong1 冠:guan1 关:guan1 管:guan3 圭:gui1 郭:guo1 韩:han2 郝:hao3 好:hao3 何:he2 侯:hou2 虎:hu3 华:hua2 桦:hua4 会:hui4 基:ji1 稽:ji1 吉:ji2 汲:ji2 籍:ji2 姜:jiang1 蒋:jiang3 教:jiao4 娇:jiao1 杰:jie2 洁:jie2 进:jin4 京:jing1 居:ju1 举:ju3 军:jun1 君:jun1 孔:kong3 魁:kui2 鲲:kun1 劳:lao2 磊:lei3 李:li3 利:li4 厉:li4 励:li4 连:lian2 凉:liang2 辽:liao2 陵:ling2 刘:liu2 隆:long2 楼:lou2 鲁:lu3 路:lu4 卢:lu2 罗:luo2 骆:luo4 吕:lv3 马:ma3 茂:mao4 茅:mao2 眉:mei2 美:mei3 孟:meng4 闵:min3 莫:mo4 农:nong2 欧:ou1 潘:pan1 培:pei2 裴:pei2 朋:peng2 彭:peng2 皮:pi2 平:ping2 评:ping2 浦:pu3 朴:pu3 起:qi3 强:qiang2 丘:qiu1 邱:qiu1 曲:qu1 冉:ran3 饶:rao2 任:ren4 融:rong2 如:ru2 茹:ru2 睿:rui4 上:shang4 邵:shao4 伸:shen1 沈:shen3 史:shi3 世:shi4 士:shi4 树:shu4 述:shu4 帅:shuai4 双:shuang1 水:shui3 宋:song4 孙:sun1 台:tai2 谭:tan2 唐:tang2 陶:tao2 滕:teng2 题:ti2 涂:tu2 团:tuan2 威:wei1 危:wei1 韦:wei2 伟:wei3 魏:wei4 翁:weng1 沃:wo4 乌:wu1 吴:wu2 吾:wu2 武:wu3 伍:wu3 午:wu3 锡:xi1 习:xi2 细:xi4 侠:xia2 现:xian4 享:xiang3 向:xiang4 项:xiang4 小:xiao3 孝:xiao4 谢:xie4 辛:xin1 雄:xiong2 熊:xiong2 许:xu3 叙:xu4 选:xuan3 旬:xun2 严:yan2 研:yan2 沿:yan2 彦:yan4 杨:yang2 姚:yao2 业:ye4 亦:yi4 移:yi2 以:yi3 银:yin2 尹:yin3 尤:you2 于:yu2 余:yu2 俞:yu2 裕:yu4 园:yuan2 原:yuan2 圆:yuan2 袁:yuan2 曾:zeng1 张:zhang1 支:zhi1 治:zhi4 忠:zhong1 中:zhong1 仲:zhong4 周:zhou1 朱:zhu1 壮:zhuang4 资:zi1 自:zi4 祖:zu3 左:zuo3 佐:zuo3 作:zuo4',
  },
];

// 禁止直接作为名字字符的字（剔除前一步混入的不雅/病态/亲属/无意义字）
const FORBIDDEN_GIVEN_CHARS = new Set(
  '苟操乜丑尿屎死鬼尸粪屁傻笨贱烂刁奸淫嫖娼毒癌瘤杀盗贼囚败货骗骚魔狱灾汗涎渣蠢疯癫聋哑瘸跛秃穷饿酸脏臭腐残缺朽苦难怨怯愚误诱逃遭避错险破灭裂葬坟墓棺哭泣嚎咒煞孽罪刑脓疹癣疮耻痴疾墩叔伯舅爹妈姨嫂婆爷奶啃戳挤堵'
    .split('')
);

// 补充一些专门的生僻但雅致的好字（《诗经》《楚辞》高频耐看字）
const EXTRA_POETIC_CHARS =
  '珩:heng2 珏:jue2 琰:yan3 琬:wan3 琛:chen1 琚:ju1 琨:kun1 瑜:yu2 璋:zhang1 璨:can4 璟:jing3 璇:xuan2 瑾:jin3 璐:lu4 璎:ying1 瓒:zan4 澈:che4 洄:hui2 汀:ting1 汐:xi1 沅:yuan2 沐:mu4 沦:lun2 沧:cang1 沨:feng1 沫:mo4 河:he2 沸:fei4 泓:hong2 泳:yong3 洌:lie4 洛:luo4 洵:xun2 洽:qia4 津:jin1 浔:xun2 浣:huan4 浦:pu3 浩:hao4 浪:lang4 浮:fu2 海:hai3 浸:jin4 涅:nie4 消:xiao1 涉:she4 涌:yong3 涯:ya2 涵:han2 涸:he2 凉:liang2 淀:dian4 渊:yuan1 淑:shu1 淳:chun2 淮:huai2 淼:miao3 清:qing1 渝:yu2 渠:qu2 渡:du4 渤:bo2 温:wen1 湖:hu2 湘:xiang1 湛:zhan4 湑:xu3 湄:mei2 湍:tuan1 湉:tian2 源:yuan2 溢:yi4 溯:su4 溪:xi1 溶:rong2 溟:ming2 漪:yi1 漫:man4 潇:xiao1 澈:che4 澜:lan2 澄:cheng2 瀚:han4 瀛:ying2 灏:hao4 灞:ba4 蔚:wei4 芣:fu2 苡:yi3 苓:ling2 茝:chai3 茗:ming2 茴:hui2 荃:quan2 荑:yi2 荇:xing4 莞:wan3 莯:mu4 莫:mo4 莘:shen1 菁:jing1 菂:di4 菡:han4 萏:dan4 菱:ling2 萌:meng2 萍:ping2 萚:tuo4 落:luo4 萱:xuan1 葶:ting2 葛:ge3 蒎:pai4 葵:kui2 蒪:bo2 蒂:di4 蒋:jiang3 蒙:meng2 蒜:suan4 蒲:pu2 蓁:zhen1 蓄:xu4 蓉:rong2 蓑:suo1 蓓:bei4 蓝:lan2 蓟:ji4 蓬:peng2 蓼:liao3 蔓:man4 蕙:hui4 蕨:jue2 蕤:rui2 蕊:rui3 蕣:shun4 蕨:jue2 薇:wei1 薜:bi4 薛:xue1 薰:xun1 蘅:heng2 藻:zao3 蘩:fan2 兰:lan2 枂:yue4 杋:fan2 构:gou4 枍:yi4 枇:pi2 枋:fang1 析:xi1 枕:zhen3 枚:mei2 果:guo3 枝:zhi1 枢:shu1 枫:feng1 枭:xiao1 枯:ku1 枹:fu1 枻:yi4 柑:gan1 柚:you4 柜:gui4 柠:ning2 柔:rou2 柯:ke1 柳:liu3 柴:chai2 栈:zhan4 栋:dong4 栩:xu3 核:he2 桂:gui4 桃:tao2 桅:wei2 桉:an1 桐:tong2 桑:sang1 桓:huan2 桥:qiao2 桦:hua4 桧:gui4 桢:zhen1 栟:bin1 栣:ren2 梦:meng4 梧:wu2 梢:shao1 梵:fan4 棂:ling2 梒:han2 梓:zi3 梗:geng3 梨:li2 梭:suo1 梯:ti1 械:xie4 梳:shu1 棋:qi2 棍:gun4 棕:zong1 棠:tang2 棣:di4 椒:jiao1 棕:zong1 枣:zao3 棚:peng2 栋:dong4 椆:chou2 椈:ju2 椑:bi1 植:zhi2 椎:zhui1 椒:jiao1 椿:chun1 椰:ye1 楉:ruo4 楞:leng2 楠:nan2 楷:kai3 楫:ji2 楙:mao4 楹:ying2 楬:jie2 榆:yu2 榕:rong2 榛:zhen1 榜:bang3 榅:wen1 槟:bin1 榐:zhan3 荣:rong2 榴:liu2 榷:que4 榻:ta4 槛:jian4 榱:cui1 槟:bin1 樱:ying1 槿:jin3 橙:cheng2 樵:qiao2 朴:pu3 树:shu4 樽:zun1 樾:yue4 橄:gan3 橇:qiao1 橐:tuo2 檀:tan2 檐:yan2 檞:jie3 檟:jia3 檥:yi3 檧:song1 檵:ji4 櫆:kui2 櫜:gao1 櫝:du2 櫞:yuan2 櫹:xiao1 欀:xiang1 欇:she4 欈:zui4 欑:cuan2 郁:yu4 旻:min2 旼:min2 昄:ban3 昅:ji2 昋:gui4 昕:xin1 昍:xuan1 昀:yun2 昂:ang2 昐:fen1 昒:hu1 易:yi4 昔:xi1 昕:xin1 昙:tan2 昘:fang3 昙:tan2 映:ying4 春:chun1 昧:mei4 昨:zuo2 昡:xuan4 昢:po4 昣:zhen3 昭:zhao1 昭:zhao1 昰:shi4 是:shi4 昱:yu4 昪:bian4 昫:xu4 昬:hun1 昭:zhao1 昲:fei4 昴:mao3 昵:ni4 昶:chang3 昷:wen1 昼:zhou4 昹:ai4 显:xian3 昻:ang2 晃:huang3 晁:chao2 时:shi2 晋:jin4 晅:xuan1 晆:kui2 晇:ku1 晈:jiao3 晋:jin4 晏:yan4 晊:zhi4 晓:xiao3 晔:ye4 晕:yun4 晖:hui1 晗:han2 晘:han4 晙:jun4 晚:wan3 昼:zhou4 晟:sheng4 晡:bu1 晢:zhe2 晤:wu4 晦:hui4 晨:chen2 晫:zhuo2 普:pu3 景:jing3 晰:xi1 晴:qing2 晶:jing1 晷:gui3 智:zhi4 晾:liang4 暂:zan4 暄:xuan1 暇:xia2 晕:yun4 晖:hui1 暑:shu3 暖:nuan3 暗:an4 旸:yang2 暝:ming2 暧:ai4 暨:ji4 暮:mu4 昵:ni4 暴:bao4 暜:pu3 曙:shu3 曜:yao4 曝:pu4 曦:xi1 暾:tun1 曀:yi4 曐:xing1 曔:jing3 曕:yan4 曙:shu3 曜:yao4 旷:kuang4 曡:die2 曤:huo4 曦:xi1 曨:long2 曪:luo2 曫:luan2 晒:shai4 晓:xiao3 晔:ye4 晕:yun4 晖:hui1 晗:han2 晚:wan3 晟:sheng4 晤:wu4 晦:hui4 晨:chen2 普:pu3 景:jing3 晰:xi1 晴:qing2 晶:jing1 智:zhi4 暄:xuan1 暇:xia2 暖:nuan3 暗:an4 暝:ming2 暮:mu4 曙:shu3 曜:yao4 曦:xi1';

// 为防止极生僻偏字混入，只收录常用度较高、一般读者能认得的额外雅字
const SAFE_EXTRA_POETIC_CHARS = new Set(
  '珩珏琰琬琛琚琨瑜璋璨璟璇瑾璐璎澈洄汀汐沅沐沦沧沨沫泓洌洛洵津浔浣浦浩浪浮海涅涯涵淀渊淑淳淮淼清渝渠渡温湖湘湛湄湍湉源溢溯溪溶溟漪漫潇澜澄瀚瀛灏蔚苓茗茴荃莞莘菁菡萏菱萌萍落萱葶葵蒂蒙蒲蓁蓉蓓蓝蓬蓼蔓蕙蕤蕊薇薛薰蘅藻兰构析枕枚果枝枢枫枯柑柚柜柠柔柯柳栈栋栩核桂桃桅桉桐桑桓桥桦桧桢梦梧梢梵棂梓梗梨梭梯梳棋棕棠棣椒椿椰楠楷楫楹榆榕榛荣榴樱槿橙樵树樽樾橄檀檐郁旻昕昀昂易昔昙映春昭昱昵昶昼显晃晁晋晏晓晔晖晗晚晟晤晦晨普景晰晴晶智暄暇暖暗暝暮曙曜曦暾'
    .split('')
);

// 声母提取
function getInitial(plain: string): string {
  if (/^(zh|ch|sh)/.test(plain)) return plain.slice(0, 2);
  if (/^[bpmfdtnlgkhjqxrzcsyw]/.test(plain)) return plain[0];
  return '';
}

function buildChineseCharPool(): ChineseCharEntry[] {
  const map = new Map<string, ChineseCharEntry>();

  const upsert = (
    char: string,
    py: string,
    genres: ChineseGenreTag[],
    eras: CharEra[],
    g: CharGender,
    pos: CharPos,
    moods: CharMood[],
    layer: CharLayer,
    isCore: boolean
  ) => {
    if (!char || char.length !== 1 || !/^[a-z]+[1-4]$/.test(py)) return;
    if (FORBIDDEN_GIVEN_CHARS.has(char)) return;
    const plain = stripTone(py);
    const tone = Number(py.slice(-1)) as 1 | 2 | 3 | 4;
    const isAi = AI_CLICHE_CHARS.has(char);
    const isTrendy = TRENDY_CHARS.has(char);
    const effectiveLayer: CharLayer = isTrendy ? 'trendy' : layer;

    const existing = map.get(char);
    if (!existing) {
      map.set(char, {
        char,
        py,
        plain,
        initial: getInitial(plain),
        tone,
        pos,
        g,
        eras: [...eras],
        moods: [...moods],
        layer: effectiveLayer,
        genres: [...genres],
        aiCliche: isAi,
        core: isCore,
      });
      return;
    }

    if (isCore) {
      existing.core = true;
      // 核心池定义优先覆盖扩展池的宽泛 genres / eras / moods
      for (const ge of genres) {
        if (!existing.genres.includes(ge)) existing.genres.push(ge);
      }
      for (const er of eras) {
        if (!existing.eras.includes(er)) existing.eras.push(er);
      }
      for (const md of moods) {
        if (!existing.moods.includes(md)) existing.moods.push(md);
      }
      if (existing.g !== g) existing.g = 'n';
      if (existing.pos !== pos) existing.pos = 'b';
    } else if (!existing.core) {
      for (const ge of genres) {
        if (!existing.genres.includes(ge)) existing.genres.push(ge);
      }
      for (const er of eras) {
        if (!existing.eras.includes(er)) existing.eras.push(er);
      }
      for (const md of moods) {
        if (!existing.moods.includes(md)) existing.moods.push(md);
      }
      if (existing.g !== g) existing.g = 'n';
      if (existing.pos !== pos) existing.pos = 'b';
    }
    if (isTrendy) existing.layer = 'trendy';
    if (isAi) existing.aiCliche = true;
  };

  for (const grp of RAW_CHAR_GROUPS) {
    const isCore = grp.core !== false;
    for (const tok of grp.tokens.trim().split(/\s+/)) {
      if (!tok) continue;
      const [char, py] = tok.split(':');
      if (!char || !py || char.length !== 1) continue;
      upsert(char, py, grp.genres, grp.eras, grp.g, grp.pos, grp.moods, grp.layer, isCore);
    }
  }

  for (const tok of EXTRA_POETIC_CHARS.trim().split(/\s+/)) {
    if (!tok) continue;
    const [char, py] = tok.split(':');
    if (!char || !py || !SAFE_EXTRA_POETIC_CHARS.has(char)) continue;
    upsert(char, py, ['wuxia', 'pseudo_east'], ['youth', 'adult'], 'n', 'b', ['scholar', 'aloof'], 'rare', false);
  }

  return Array.from(map.values());
}

const CHINESE_CHAR_POOL: ChineseCharEntry[] = buildChineseCharPool();

// 为避免跨题材合并污染年代/性别/气质（如把长辈字或武侠动词混入现代青年），
// 同步导出按「核心组」隔离的精确槽位列表供引擎按需直取。
// 不宜直接入名的消极/病态/亲属/动物/器物/粗粝动词（仅从生成槽位剔除，保留在完整字池中）
const SLOT_EXCLUDED_CHARS = new Set(
  '恨愁怒哀泣哭悲痛死丧尸鬼魂魄骨骸墓坟冢碑棺腐朽残碎裂破折断溺沉昏哑聋瞎瘸跛秃虫蛇蝎蜈蟾蛛鸦猿蝠犬狼虎豹猪狗猫鼠牛羊鸡鸭鹅卧眠扫拭洗濯漱饮酌斟俯仰挑跳缠结绑缚妄俗鼓闪辨辩著耻痴疾墩叔伯舅爹妈姨嫂婆爷奶愚蠢笨呆傻疯癫烂臭脓疹癣疮癌瘤毒咒煞孽罪刑狱贼盗骗贱穷饿寥茫啃戳挤堵党农工社财裾击筹访勇窗米浪梨湾阁园亭画舞声谷册笔藓廊矗伐蛟蝉锅碗门墙桥港岛街巷冕'
    .split('')
);

const CURATED_CHAR_SLOTS: CuratedCharSlot[] = (() => {
  const byChar = new Map(CHINESE_CHAR_POOL.map((c) => [c.char, c]));
  const slots: CuratedCharSlot[] = [];
  for (const grp of RAW_CHAR_GROUPS) {
    if (grp.core === false) continue;
    const seen = new Set<string>();
    const chars: ChineseCharEntry[] = [];
    for (const tok of grp.tokens.trim().split(/\s+/)) {
      if (!tok) continue;
      const ch = tok.split(':')[0];
      if (!ch || ch.length !== 1 || seen.has(ch)) continue;
      if (SLOT_EXCLUDED_CHARS.has(ch)) continue;
      const entry = byChar.get(ch);
      if (!entry) continue;
      seen.add(ch);
      chars.push(entry);
    }
    if (chars.length > 0) {
      slots.push({
        genres: grp.genres,
        eras: grp.eras,
        g: grp.g,
        moods: grp.moods,
        chars,
      });
    }
  }
  return slots;
})();

// 常见补充汉字拼音字典（用于锁字、全书现有角色同音检测等）
const EXTRA_CHAR_PINYIN_RAW =
  '一:yi1 二:er4 三:san1 四:si4 五:wu3 六:liu4 七:qi1 八:ba1 九:jiu3 十:shi2 大:da4 小:xiao3 老:lao3 子:zi3 女:nv3 男:nan2 人:ren2 天:tian1 地:di4 日:ri4 月:yue4 年:nian2 家:jia1 国:guo2 上:shang4 下:xia4 中:zhong1 内:nei4 外:wai4 前:qian2 后:hou4 左:zuo3 右:you4 东:dong1 西:xi1 南:nan2 北:bei3 生:sheng1 死:si3 走:zou3 来:lai2 去:qu4 出:chu1 入:ru4 看:kan4 听:ting1 说:shuo1 读:du2 写:xie3 森:sen1 鑫:xin1 焱:yan4 垚:yao2 淼:miao3 晶:jing1 磊:lei3 众:zhong4 品:pin3 吕:lv3 昌:chang1 朋:peng2 多:duo1 少:shao3 高:gao1 低:di1 长:chang2 短:duan3 新:xin1 旧:jiu4 好:hao3 坏:huai4 真:zhen1 假:jia3 虚:xu1 实:shi2 明:ming2 暗:an4 强:qiang2 弱:ruo4 善:shan4 恶:e4 丑:chou3 胖:pang4 瘦:shou4 病:bing4 痛:tong4 苦:ku3 乐:le4 疼:teng2 肚:du4 胃:wei4 肠:chang2 屎:shi3 尿:niao4 屁:pi4 操:cao1 傻:sha3 逼:bi1 瓜:gua1 狗:gou3 猪:zhu1 鸡:ji1 鸭:ya1 鹅:e2 龟:gui1 鳖:bie1 蛋:dan4 滚:gun3 垃:la1 圾:ji1 痿:wei3 阳:yang2 魏:wei4 范:fan4 进:jin4 塔:ta3 兔:tu4 侯:hou2 猴:hou2 钱:qian2 超:chao1 必:bi4 亡:wang2 王:wang2 霸:ba4 混:hun2 牛:niu2 吴:wu2 李:li3 游:you2 添:tian1 克:ke4 刑:xing2 星:xing1 幸:xing4 邢:xing2';

const CHAR_PINYIN_MAP: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  for (const s of SURNAMES) {
    if (s.text.length === 1 && !m.has(s.text)) {
      m.set(s.text, s.pinyin[0]);
    }
  }
  for (const c of CHINESE_CHAR_POOL) {
    m.set(c.char, c.py);
  }
  for (const tok of EXTRA_CHAR_PINYIN_RAW.split(/\s+/)) {
    const [ch, py] = tok.split(':');
    if (ch && py && !m.has(ch)) m.set(ch, py);
  }
  return m;
})();

// ============================================================================
// 3. 古风 字 / 号 / 道号 双字词根池（130+）
// ============================================================================

const WUXIA_COURTESY_NAMES: StyledPhraseEntry[] = [
  // everyday
  { text: '青崖', mood: 'everyday' }, { text: '云帆', mood: 'everyday' }, { text: '松泉', mood: 'everyday' },
  { text: '折枝', mood: 'everyday' }, { text: '长风', mood: 'everyday' }, { text: '渡江', mood: 'everyday' },
  { text: '寻春', mood: 'everyday' }, { text: '听雨', mood: 'everyday' }, { text: '观海', mood: 'everyday' },
  { text: '逐日', mood: 'everyday' }, { text: '踏雪', mood: 'everyday' }, { text: '负薪', mood: 'everyday' },
  { text: '问渔', mood: 'everyday' }, { text: '归牧', mood: 'everyday' }, { text: '眠云', mood: 'everyday' },
  { text: '看花', mood: 'everyday' }, { text: '醉白', mood: 'everyday' }, { text: '伴松', mood: 'everyday' },
  { text: '寄南', mood: 'everyday' }, { text: '望舒', mood: 'everyday' }, { text: '景初', mood: 'everyday' },
  { text: '清越', mood: 'everyday' }, { text: '平生', mood: 'everyday' }, { text: '安然', mood: 'everyday' },
  { text: '乐之', mood: 'everyday' }, { text: '行简', mood: 'everyday' }, { text: '怀瑾', mood: 'everyday' },
  { text: '抱阳', mood: 'everyday' }, { text: '溪南', mood: 'everyday' }, { text: '山居', mood: 'everyday' },
  // scholar
  { text: '守一', mood: 'scholar' }, { text: '明远', mood: 'scholar' }, { text: '知白', mood: 'scholar' },
  { text: '抱朴', mood: 'scholar' }, { text: '景行', mood: 'scholar' }, { text: '问心', mood: 'scholar' },
  { text: '济世', mood: 'scholar' }, { text: '无咎', mood: 'scholar' }, { text: '致远', mood: 'scholar' },
  { text: '敬之', mood: 'scholar' }, { text: '慎独', mood: 'scholar' }, { text: '修齐', mood: 'scholar' },
  { text: '笃行', mood: 'scholar' }, { text: '博雅', mood: 'scholar' }, { text: '温故', mood: 'scholar' },
  { text: '知非', mood: 'scholar' }, { text: '思齐', mood: 'scholar' }, { text: '明诚', mood: 'scholar' },
  { text: '格物', mood: 'scholar' }, { text: '居易', mood: 'scholar' }, { text: '乐山', mood: 'scholar' },
  { text: '养浩', mood: 'scholar' }, { text: '存素', mood: 'scholar' }, { text: '敦复', mood: 'scholar' },
  { text: '伯言', mood: 'scholar' }, { text: '仲宣', mood: 'scholar' }, { text: '子敬', mood: 'scholar' },
  { text: '季常', mood: 'scholar' }, { text: '叔度', mood: 'scholar' }, { text: '公明', mood: 'scholar' },
  { text: '文渊', mood: 'scholar' }, { text: '彦章', mood: 'scholar' }, { text: '元亮', mood: 'scholar' },
  { text: '道玄', mood: 'scholar' },
  // aloof
  { text: '太虚', mood: 'aloof' }, { text: '鹤归', mood: 'aloof' }, { text: '长庚', mood: 'aloof' },
  { text: '微尘', mood: 'aloof' }, { text: '听澜', mood: 'aloof' }, { text: '忘机', mood: 'aloof' },
  { text: '归鸿', mood: 'aloof' }, { text: '凌虚', mood: 'aloof' }, { text: '玄微', mood: 'aloof' },
  { text: '止水', mood: 'aloof' }, { text: '浮光', mood: 'aloof' }, { text: '寒山', mood: 'aloof' },
  { text: '疏影', mood: 'aloof' }, { text: '孤云', mood: 'aloof' }, { text: '野鹤', mood: 'aloof' },
  { text: '松涛', mood: 'aloof' }, { text: '秋水', mood: 'aloof' }, { text: '苍梧', mood: 'aloof' },
  { text: '白露', mood: 'aloof' }, { text: '素心', mood: 'aloof' }, { text: '澹台', mood: 'aloof' },
  { text: '云樵', mood: 'aloof' }, { text: '雪庐', mood: 'aloof' }, { text: '空谷', mood: 'aloof' },
  { text: '无尘', mood: 'aloof' }, { text: '乘物', mood: 'aloof' }, { text: '太素', mood: 'aloof' },
  { text: '玄素', mood: 'aloof' }, { text: '清虚', mood: 'aloof' }, { text: '寂寥', mood: 'aloof' },
  { text: '鹤鸣', mood: 'aloof' }, { text: '归去', mood: 'aloof' },
  // sharp
  { text: '赤霄', mood: 'sharp' }, { text: '照夜', mood: 'sharp' }, { text: '破军', mood: 'sharp' },
  { text: '惊蛰', mood: 'sharp' }, { text: '孤锋', mood: 'sharp' }, { text: '凌霜', mood: 'sharp' },
  { text: '折戟', mood: 'sharp' }, { text: '断水', mood: 'sharp' }, { text: '朔风', mood: 'sharp' },
  { text: '北辰', mood: 'sharp' }, { text: '天权', mood: 'sharp' }, { text: '擎苍', mood: 'sharp' },
  { text: '横刀', mood: 'sharp' }, { text: '铁衣', mood: 'sharp' }, { text: '霜刃', mood: 'sharp' },
  { text: '鸣镝', mood: 'sharp' }, { text: '烈阳', mood: 'sharp' }, { text: '掣电', mood: 'sharp' },
  { text: '惊鸿', mood: 'sharp' }, { text: '裂帛', mood: 'sharp' }, { text: '淬星', mood: 'sharp' },
  // eerie
  { text: '守夜', mood: 'eerie' }, { text: '灯烬', mood: 'eerie' }, { text: '青灯', mood: 'eerie' },
  { text: '纸鸢', mood: 'eerie' }, { text: '残钟', mood: 'eerie' }, { text: '归墟', mood: 'eerie' },
  { text: '幽兰', mood: 'eerie' }, { text: '问卜', mood: 'eerie' }, { text: '栖鸦', mood: 'eerie' },
  { text: '寒灯', mood: 'eerie' }, { text: '夜渡', mood: 'eerie' }, { text: '孤灯', mood: 'eerie' },
  { text: '霜钟', mood: 'eerie' }, { text: '渡魂', mood: 'eerie' }, { text: '借梦', mood: 'eerie' },
  { text: '无灯', mood: 'eerie' }, { text: '旧梦', mood: 'eerie' }, { text: '冷香', mood: 'eerie' },
  { text: '暗潮', mood: 'eerie' }, { text: '灰烬', mood: 'eerie' }, { text: '枯井', mood: 'eerie' },
];

const REPUBLIC_ALIASES: StyledPhraseEntry[] = [
  { text: '鹤鸣', mood: 'scholar' }, { text: '敬之', mood: 'scholar' }, { text: '怀素', mood: 'scholar' },
  { text: '秋水', mood: 'aloof' }, { text: '白露', mood: 'aloof' }, { text: '铁砚', mood: 'sharp' },
  { text: '西窗', mood: 'everyday' }, { text: '云亭', mood: 'everyday' }, { text: '仲文', mood: 'scholar' },
  { text: '伯钧', mood: 'scholar' }, { text: '叔恒', mood: 'scholar' }, { text: '季康', mood: 'scholar' },
  { text: '景初', mood: 'everyday' }, { text: '慕白', mood: 'aloof' }, { text: '止园', mood: 'aloof' },
  { text: '醒民', mood: 'sharp' }, { text: '震东', mood: 'sharp' }, { text: '守拙', mood: 'scholar' },
  { text: '涵虚', mood: 'aloof' }, { text: '寄云', mood: 'everyday' }, { text: '饮冰', mood: 'sharp' },
  { text: '漱芳', mood: 'scholar' }, { text: '抱一', mood: 'scholar' }, { text: '半农', mood: 'everyday' },
  { text: '听松', mood: 'aloof' }, { text: '梅岑', mood: 'scholar' }, { text: '竹溪', mood: 'everyday' },
  { text: '兰亭', mood: 'scholar' }, { text: '砚秋', mood: 'scholar' }, { text: '霜痕', mood: 'eerie' },
  { text: '孤帆', mood: 'aloof' }, { text: '沧海', mood: 'sharp' }, { text: '问渔', mood: 'everyday' },
  { text: '拙庵', mood: 'scholar' }, { text: '旧雨', mood: 'eerie' }, { text: '青衫', mood: 'everyday' },
  { text: '南楼', mood: 'everyday' }, { text: '北窗', mood: 'everyday' }, { text: '疏狂', mood: 'sharp' },
  { text: '微澜', mood: 'aloof' }, { text: '慎余', mood: 'scholar' }, { text: '明庵', mood: 'scholar' },
  { text: '润之', mood: 'everyday' }, { text: '德邻', mood: 'everyday' }, { text: '适之', mood: 'scholar' },
  { text: '任公', mood: 'scholar' }, { text: '觉非', mood: 'sharp' }, { text: '闻天', mood: 'sharp' },
  { text: '雪岑', mood: 'aloof' }, { text: '静安', mood: 'scholar' }, { text: '子佩', mood: 'scholar' },
  { text: '曼青', mood: 'everyday' }, { text: '令仪', mood: 'scholar' }, { text: '佩兰', mood: 'everyday' },
  { text: '蘅芜', mood: 'aloof' }, { text: '黛青', mood: 'aloof' }, { text: '漪澜', mood: 'aloof' },
  { text: '霏羽', mood: 'aloof' }, { text: '素心', mood: 'scholar' }, { text: '纫秋', mood: 'scholar' },
  { text: '宛尘', mood: 'eerie' }, { text: '冷梅', mood: 'eerie' }, { text: '烟雨', mood: 'eerie' },
  { text: '夜莺', mood: 'eerie' }, { text: '青雀', mood: 'everyday' }, { text: '锦堂', mood: 'everyday' },
  { text: '鸿渐', mood: 'scholar' }, { text: '济苍', mood: 'sharp' }, { text: '复生', mood: 'sharp' },
  { text: '铎声', mood: 'sharp' }, { text: '铭斋', mood: 'scholar' }, { text: '衡山', mood: 'scholar' },
  { text: '钧天', mood: 'sharp' }, { text: '枢密', mood: 'eerie' }, { text: '绪初', mood: 'scholar' },
  { text: '钦明', mood: 'scholar' }, { text: '庭芳', mood: 'everyday' }, { text: '怀民', mood: 'everyday' },
  { text: '承志', mood: 'everyday' }, { text: '启明', mood: 'everyday' },
];

// ============================================================================
// 4. 架空 / 轻异域 · 伪中式（pseudo_east）
// ============================================================================

const PSEUDO_EAST_CURATED: Array<{ text: string; g: CharGender; mood: CharMood }> = [
  { text: '洛伊', g: 'n', mood: 'everyday' }, { text: '柯林', g: 'm', mood: 'everyday' },
  { text: '维安', g: 'n', mood: 'everyday' }, { text: '米洛', g: 'm', mood: 'everyday' },
  { text: '苏莱', g: 'f', mood: 'aloof' }, { text: '兰斯', g: 'm', mood: 'sharp' },
  { text: '伊宁', g: 'f', mood: 'everyday' }, { text: '诺澜', g: 'n', mood: 'aloof' },
  { text: '安格', g: 'm', mood: 'everyday' }, { text: '希微', g: 'f', mood: 'aloof' },
  { text: '夏尔', g: 'm', mood: 'everyday' }, { text: '莱恩', g: 'm', mood: 'sharp' },
  { text: '塞恩', g: 'm', mood: 'sharp' }, { text: '迦南', g: 'n', mood: 'aloof' },
  { text: '弥生', g: 'n', mood: 'scholar' }, { text: '星沉', g: 'n', mood: 'aloof' },
  { text: '洛川', g: 'm', mood: 'aloof' }, { text: '黎昼', g: 'n', mood: 'eerie' },
  { text: '伊澄', g: 'f', mood: 'everyday' }, { text: '霜渡', g: 'n', mood: 'aloof' },
  { text: '云泊', g: 'm', mood: 'aloof' }, { text: '时见', g: 'n', mood: 'everyday' },
  { text: '闻野', g: 'm', mood: 'sharp' }, { text: '知夏', g: 'f', mood: 'everyday' },
  { text: '晏秋', g: 'm', mood: 'scholar' }, { text: '陆离', g: 'n', mood: 'eerie' },
  { text: '景澄', g: 'm', mood: 'scholar' }, { text: '清和', g: 'n', mood: 'everyday' },
  { text: '艾琳', g: 'f', mood: 'everyday' }, { text: '诺亚', g: 'm', mood: 'everyday' },
  { text: '瑟琳', g: 'f', mood: 'aloof' }, { text: '洛克', g: 'm', mood: 'sharp' },
  { text: '伊泽', g: 'm', mood: 'sharp' }, { text: '弥夏', g: 'f', mood: 'everyday' },
  { text: '苏白', g: 'n', mood: 'aloof' }, { text: '莱拉', g: 'f', mood: 'everyday' },
  { text: '柯诺', g: 'm', mood: 'everyday' }, { text: '希尔', g: 'n', mood: 'aloof' },
  { text: '维拉', g: 'f', mood: 'sharp' }, { text: '伊莱', g: 'm', mood: 'everyday' },
  { text: '安洛', g: 'n', mood: 'everyday' }, { text: '兰庭', g: 'm', mood: 'scholar' },
  { text: '迦罗', g: 'm', mood: 'sharp' }, { text: '弥音', g: 'f', mood: 'eerie' },
  { text: '朔风', g: 'm', mood: 'sharp' }, { text: '闻溪', g: 'f', mood: 'everyday' },
  { text: '知南', g: 'n', mood: 'everyday' }, { text: '照野', g: 'm', mood: 'sharp' },
  { text: '栖云', g: 'n', mood: 'aloof' }, { text: '宿雨', g: 'f', mood: 'eerie' },
  { text: '归岚', g: 'n', mood: 'aloof' }, { text: '临川', g: 'm', mood: 'scholar' },
  { text: '叙白', g: 'm', mood: 'scholar' }, { text: '折霜', g: 'f', mood: 'aloof' },
  { text: '听潮', g: 'n', mood: 'aloof' }, { text: '见微', g: 'n', mood: 'scholar' },
  { text: '停云', g: 'n', mood: 'aloof' }, { text: '疏月', g: 'f', mood: 'aloof' },
  { text: '澄昼', g: 'm', mood: 'everyday' }, { text: '夜阑', g: 'n', mood: 'eerie' },
  { text: '暮灯', g: 'n', mood: 'eerie' }, { text: '寒鸦', g: 'm', mood: 'eerie' },
  { text: '白昼', g: 'n', mood: 'everyday' }, { text: '青野', g: 'm', mood: 'everyday' },
  { text: '苍兰', g: 'f', mood: 'aloof' }, { text: '绯色', g: 'f', mood: 'eerie' },
  { text: '灰塔', g: 'm', mood: 'eerie' }, { text: '汐音', g: 'f', mood: 'aloof' },
  { text: '汀兰', g: 'f', mood: 'scholar' }, { text: '屿南', g: 'n', mood: 'everyday' },
  { text: '渡霜', g: 'n', mood: 'aloof' }, { text: '浔阳', g: 'm', mood: 'scholar' },
  { text: '霁川', g: 'm', mood: 'aloof' }, { text: '初见', g: 'f', mood: 'everyday' },
  { text: '今昼', g: 'n', mood: 'everyday' }, { text: '以宁', g: 'f', mood: 'everyday' },
  { text: '予安', g: 'n', mood: 'everyday' }, { text: '辞忧', g: 'n', mood: 'aloof' },
  { text: '逢春', g: 'f', mood: 'everyday' }, { text: '过客', g: 'm', mood: 'eerie' },
  { text: '远帆', g: 'm', mood: 'everyday' }, { text: '浮生', g: 'n', mood: 'aloof' },
  { text: '长眠', g: 'n', mood: 'eerie' }, { text: '微光', g: 'f', mood: 'everyday' },
  { text: '静默', g: 'n', mood: 'eerie' }, { text: '余烬', g: 'm', mood: 'sharp' },
  { text: '凛冬', g: 'm', mood: 'sharp' }, { text: '秋分', g: 'f', mood: 'everyday' },
  { text: '夏至', g: 'n', mood: 'everyday' }, { text: '谷雨', g: 'f', mood: 'scholar' },
  { text: '霜降', g: 'n', mood: 'aloof' }, { text: '小满', g: 'f', mood: 'everyday' },
  { text: '白露', g: 'f', mood: 'aloof' }, { text: '芒种', g: 'm', mood: 'everyday' },
  { text: '惊蛰', g: 'm', mood: 'sharp' }, { text: '清明', g: 'n', mood: 'scholar' },
  { text: '伊芙', g: 'f', mood: 'everyday' }, { text: '米拉', g: 'f', mood: 'everyday' },
  { text: '卡修', g: 'm', mood: 'sharp' }, { text: '斐洛', g: 'm', mood: 'scholar' },
  { text: '西格', g: 'm', mood: 'sharp' }, { text: '阿洛', g: 'n', mood: 'everyday' },
  { text: '苏格', g: 'm', mood: 'scholar' }, { text: '诺恩', g: 'm', mood: 'aloof' },
  { text: '芙蕾', g: 'f', mood: 'everyday' }, { text: '提奥', g: 'm', mood: 'everyday' },
];

const PSEUDO_EAST_PREFIX_M = '洛 柯 维 米 兰 诺 安 夏 莱 塞 迦 弥 伊 卡 斐 索 赫 托 尼 利 亚 艾 闻 知 晏 陆 景 澄 溯 栖 临 照'.split(' ');
const PSEUDO_EAST_PREFIX_F = '伊 苏 希 诺 弥 夏 艾 瑟 莱 维 芙 米 露 莎 黛 汀 汐 霁 澄 栖 知 闻 折 疏 微 霜 霏 初'.split(' ');
const PSEUDO_EAST_SUFFIX_M = '伊 林 安 洛 斯 澜 格 尔 恩 泽 克 修 汀 川 渡 泊 野 秋 澄 帆 塔 潮 渊 昼 叙 衡 铭 铎 朔 岚 鸣'.split(' ');
const PSEUDO_EAST_SUFFIX_F = '宁 莱 希 微 澄 琳 拉 音 露 莉 薇 娜 汐 岚 兰 霜 霏 羽 谣 歌 夏 夜 暮 灯 月 漪 影 辞 汀 屿'.split(' ');
const PSEUDO_EAST_SURNAMES = '洛 柯 维 苏 兰 伊 诺 安 希 夏 莱 塞 迦 弥 陆 景 晏 闻 知 澄 霜 栖 汀 汐 霁 斐 索 赫 苍 素 绯 灰'.split(' ');
const PSEUDO_EAST_ALIASES = [
  '苍狼', '白隼', '灰鸦', '夜鸮', '潮汐守望', '折霜人', '孤灯客', '渡舟者', '无名氏', '长昼行者',
  '暮钟', '寒铁', '银羽', '锈剑', '断弓', '拾光', '听潮', '逐风', '守塔人', '问星者',
  '碎镜', '残卷', '青釉', '绯印', '白契', '黑羽', '雾航', '霜蹄', '沉沙', '远钟',
  '空庭', '静海', '朔月', '南风', '西渡', '北望', '旧契', '新雪', '余音', '寂火',
];

// ============================================================================
// 5. 西幻 / 欧式（western: 220+ 姓, 320+ 名, 短译名优先）
// ============================================================================

const WESTERN_SURNAMES_RAW = [
  // tier 0: 经典高频短姓
  'Smith|史密斯|0', 'Brown|布朗|0', 'Miller|米勒|0', 'Wilson|威尔逊|0', 'Moore|摩尔|0',
  'Taylor|泰勒|0', 'Clark|克拉克|0', 'Hall|霍尔|0', 'Allen|艾伦|0', 'Young|杨|0',
  'King|金|0', 'Wright|赖特|0', 'Scott|斯科特|0', 'Green|格林|0', 'Baker|贝克|0',
  'Adams|亚当斯|0', 'Nelson|纳尔逊|0', 'Hill|希尔|0', 'Carter|卡特|0', 'Lewis|刘易斯|0',
  'Lee|李|0', 'Walker|沃克|0', 'White|怀特|0', 'Harris|哈里斯|0', 'Martin|马丁|0',
  'Reed|里德|0', 'Bell|贝尔|0', 'Cook|库克|0', 'Ward|沃德|0', 'Ford|福特|0',
  'Cole|科尔|0', 'Ross|罗斯|0', 'Shaw|肖|0', 'Hayes|海斯|0', 'Price|普莱斯|0',
  'Brooks|布鲁克斯|0', 'Gray|格雷|0', 'Wood|伍德|0', 'Stone|斯通|0', 'Fox|福克斯|0',
  'Grant|格兰特|0', 'Hart|哈特|0', 'Lane|莱恩|0', 'Cross|克罗斯|0', 'West|韦斯特|0',
  'North|诺斯|0', 'Hunt|亨特|0', 'Palmer|帕尔默|0', 'Burns|伯恩斯|0', 'Webb|韦布|0',
  'Mason|梅森|0', 'Blake|布莱克|0', 'Drake|德雷克|0', 'Frost|弗罗斯特|0', 'Quinn|奎因|0',
  'Vance|万斯|0', 'Hayes|海耶斯|0', 'Byrne|伯恩|0', 'Nash|纳什|0', 'Knox|诺克斯|0',
  // tier 1: 自然欧式/奇幻常用姓
  'Mercer|默瑟|1', 'Fletcher|弗莱彻|1', 'Archer|阿彻|1', 'Thatcher|撒切尔|1', 'Sawyer|索耶|1',
  'Carver|卡弗|1', 'Turner|特纳|1', 'Harper|哈珀|1', 'Cooper|库珀|1', 'Fisher|费舍尔|1',
  'Glover|格洛弗|1', 'Brewer|布鲁尔|1', 'Barker|巴克|1', 'Chandler|钱德勒|1', 'Forster|福斯特|1',
  'Goddard|戈达德|1', 'Sutton|萨顿|1', 'Barton|巴顿|1', 'Clayton|克莱顿|1', 'Dalton|道尔顿|1',
  'Eaton|伊顿|1', 'Fulton|富尔顿|1', 'Halton|霍尔顿|1', 'Milton|米尔顿|1', 'Morton|莫顿|1',
  'Norton|诺顿|1', 'Preston|普雷斯顿|1', 'Sexton|塞克斯顿|1', 'Thornton|桑顿|1', 'Weston|韦斯顿|1',
  'Albright|奥尔布赖特|1', 'Alder|奥尔德|1', 'Ashford|阿什福德|1', 'Bramwell|布拉姆韦尔|1', 'Caldwell|考德威尔|1',
  'Cromwell|克伦威尔|1', 'Davenport|达文波特|1', 'Fairfax|费尔法克斯|1', 'Garrison|加里森|1', 'Halstead|霍尔斯特德|1',
  'Kestrel|凯斯特雷尔|1', 'Lockwood|洛克伍德|1', 'Marlowe|马洛|1', 'Northwood|诺斯伍德|1', 'Oakley|奥克利|1',
  'Redwood|雷德伍德|1', 'Sinclair|辛克莱|1', 'Sterling|斯特林|1', 'Thorne|索恩|1', 'Waverly|韦弗利|1',
  'Whitaker|惠特克|1', 'Winslow|温斯洛|1', 'Vaughn|沃恩|1', 'Voss|沃斯|1', 'Keller|凯勒|1',
  'Weber|韦伯|1', 'Wagner|瓦格纳|1', 'Becker|贝克尔|1', 'Richter|里希特|1', 'Klein|克莱因|1',
  'Berger|伯格|1', 'Krause|克劳泽|1', 'Vogel|沃格尔|1', 'Moreau|莫罗|1', 'Laurent|洛朗|1',
  'Lefevre|勒费弗尔|1', 'Bernard|贝尔纳|1', 'Mercier|梅西耶|1', 'Duval|杜瓦尔|1', 'Blanc|布朗克|1',
  'Roux|鲁|1', 'Fontaine|方丹|1', 'Valen|瓦伦|1', 'Dorian|多里安|1', 'Vero|维罗|1',
  'Silva|席尔瓦|1', 'Costa|科斯塔|1', 'Moretti|莫雷蒂|1', 'Conti|孔蒂|1', 'Rossi|罗西|1',
  'Bianchi|比安奇|1', 'Ferri|费里|1', 'Lombardi|伦巴第|1', 'Sorel|索雷尔|1', 'Verne|凡尔纳|1',
  'Kovac|科瓦奇|1', 'Novak|诺瓦克|1', 'Varga|瓦尔加|1', 'Lind|林德|1', 'Holm|霍尔姆|1',
  'Berg|伯格|1', 'Falk|法尔克|1', 'Bram|布拉姆|1', 'Sloan|斯隆|1', 'Keane|基恩|1',
  'Gale|盖尔|1', 'Rowe|罗威|1', 'Hale|黑尔|1', 'Page|佩奇|1', 'Wade|韦德|1',
  'Shaw|萧|1', 'Cade|凯德|1', 'Rook|鲁克|1', 'Crow|克劳|1', 'Hawke|霍克|1',
  'Steel|斯蒂尔|1', 'Flint|弗林特|1', 'Bane|贝恩|1', 'Reeve|里夫|1', 'Vane|范恩|1',
  // tier 2: 贵族/古老/西幻典雅姓
  'Valkyr|瓦尔基尔|2', 'Aurelian|奥瑞利安|2', 'Blackwood|布莱克伍德|2', 'Ravencrest|雷文克雷斯特|2',
  'Silverthorn|西尔弗索恩|2', 'Winterbourne|温特伯恩|2', 'Highmore|海莫尔|2', 'Kingsley|金斯利|2',
  'Lancaster|兰开斯特|2', 'Montague|蒙塔古|2', 'Beaumont|博蒙特|2', 'Valken|瓦尔肯|2',
  'Cavalier|卡瓦利耶|2', 'Aldridge|奥尔德里奇|2', 'Ashworth|阿什沃思|2', 'Bellerose|贝勒罗斯|2',
  'Carlisle|卡莱尔|2', 'Devereux|德弗勒|2', 'Eldridge|埃尔德里奇|2', 'Fitzroy|菲茨罗伊|2',
  'Gainsborough|盖恩斯伯勒|2', 'Harcourt|哈考特|2', 'Ironside|艾恩赛德|2', 'Kensington|肯辛顿|2',
  'Langford|兰福德|2', 'Malfoy|马尔福|2', 'Nightingale|南丁格尔|2', 'Pendleton|彭德尔顿|2',
  'Quincy|昆西|2', 'Rosenthal|罗森塔尔|2', 'Stanhope|斯坦霍普|2', 'Templeton|坦普尔顿|2',
  'Underwood|安德伍德|2', 'Vanderbilt|范德比尔特|2', 'Wexford|韦克斯福德|2', 'Alvarado|阿尔瓦拉多|2',
  'Bellamy|贝拉米|2', 'Castellan|卡斯特兰|2', 'Delacroix|德拉克洛瓦|2', 'Everhart|埃弗哈特|2',
  'Falcone|法尔科内|2', 'Garrick|加里克|2', 'Hallowell|哈洛韦尔|2', 'Ignatius|伊格纳修斯|2',
  'Jourdain|茹尔丹|2', 'Kerrigan|克里根|2', 'Lovelace|洛夫莱斯|2', 'Montclair|蒙克莱尔|2',
  'Netherwood|内瑟伍德|2', 'Oakhart|奥克哈特|2', 'Pembrook|彭布鲁克|2', 'Ravenswood|雷文斯伍德|2',
  'St. Clair|圣克莱尔|2', 'Trelawney|特里劳尼|2', 'Umber|昂伯|2', 'Valcour|瓦尔库尔|2',
  'Whitmore|惠特莫尔|2', 'Yarrow|亚罗|2', 'Zoltan|佐尔坦|2', 'Abernathy|阿伯内西|2',
  'Baskerville|巴斯克维尔|2', 'Calloway|卡洛韦|2', 'Drummond|德拉蒙德|2', 'Endicott|恩迪科特|2',
  'Fenwick|芬威克|2', 'Gresham|格雷沙姆|2', 'Hollings|霍林斯|2', 'Ivory|艾弗里|2',
  'Kennett|肯尼特|2', 'Larkspur|拉克丝帕|2', 'Manderley|曼德利|2', 'Orchard|奥查德|2',
  'Redcliffe|雷德克利夫|2', 'Sovereign|索弗林|2', 'Valerian|瓦莱里安|2', 'Westbrook|韦斯特布鲁克|2',
  'Alden|奥尔登|2', 'Belmont|贝尔蒙特|2', 'Corvus|科维斯|2', 'Duskmore|达斯克莫尔|2',
  'Eversong|埃弗松|2', 'Farraday|法拉第|2', 'Grimshaw|格里姆肖|2', 'Holloway|霍洛韦|2',
  'Ironwood|艾恩伍德|2', 'Kestrel|凯斯特|2', 'Lothar|洛塔尔|2', 'Mornay|莫奈|2',
  'Nolan|诺兰|2', 'Osgood|奥斯古德|2', 'Prescott|普雷斯科特|2', 'Ransome|兰索姆|2',
  'Severin|塞维林|2', 'Thistle|西斯尔|2', 'Valk|瓦尔克|2', 'Wycliffe|威克利夫|2',
];

const WESTERN_GIVEN_RAW = [
  // male tier 0
  'Luke|卢克|m|0', 'Jack|杰克|m|0', 'Leo|利奥|m|0', 'Liam|利亚姆|m|0', 'Noah|诺亚|m|0',
  'Owen|欧文|m|0', 'Adam|亚当|m|0', 'Eric|埃里克|m|0', 'Mark|马克|m|0', 'Paul|保罗|m|0',
  'John|约翰|m|0', 'Carl|卡尔|m|0', 'Alan|艾伦|m|0', 'Ryan|瑞安|m|0', 'Evan|埃文|m|0',
  'Cole|科尔|m|0', 'Sean|肖恩|m|0', 'Hugo|雨果|m|0', 'Max|马克斯|m|0', 'Ben|本|m|0',
  'Finn|芬恩|m|0', 'Jude|裘德|m|0', 'Seth|赛斯|m|0', 'Dean|迪恩|m|0', 'Joel|乔尔|m|0',
  'Ian|伊恩|m|0', 'Neil|尼尔|m|0', 'Troy|特洛伊|m|0', 'Wade|韦德|m|0', 'Reid|里德|m|0',
  'Blake|布莱克|m|0', 'Chase|蔡斯|m|0', 'Grant|格兰特|m|0', 'Miles|迈尔斯|m|0', 'Simon|西蒙|m|0',
  'Peter|彼得|m|0', 'David|大卫|m|0', 'James|詹姆斯|m|0', 'Henry|亨利|m|0', 'Lucas|卢卡斯|m|0',
  'Felix|菲利克斯|m|0', 'Oscar|奥斯卡|m|0', 'Roman|罗曼|m|0', 'Victor|维克多|m|0', 'Arthur|亚瑟|m|0',
  'Daniel|丹尼尔|m|0', 'Thomas|托马斯|m|0', 'Edward|爱德华|m|0', 'Martin|马丁|m|0', 'George|乔治|m|0',
  'Albert|阿尔伯特|m|0', 'Louis|路易斯|m|0', 'Robert|罗伯特|m|0', 'Andrew|安德鲁|m|0', 'Philip|菲利普|m|0',
  // male tier 1
  'Kieran|基兰|m|1', 'Rowan|罗恩|m|1', 'Caleb|凯莱布|m|1', 'Ethan|伊桑|m|1', 'Gavin|加文|m|1',
  'Nolan|诺兰|m|1', 'Callum|卡勒姆|m|1', 'Declan|德克兰|m|1', 'Dorian|多里安|m|1', 'Julian|朱利安|m|1',
  'Adrian|阿德里安|m|1', 'Damian|达米安|m|1', 'Tristan|特里斯坦|m|1', 'Gideon|基甸|m|1', 'Elias|伊莱亚斯|m|1',
  'Jonas|乔纳斯|m|1', 'Silas|塞拉斯|m|1', 'Micah|迈卡|m|1', 'Ezra|埃兹拉|m|1', 'Jasper|贾斯珀|m|1',
  'Ronan|罗南|m|1', 'Soren|索伦|m|1', 'Arlo|阿洛|m|1', 'Milo|米洛|m|1', 'Theo|西奥|m|1',
  'Axel|阿克塞尔|m|1', 'Kael|凯尔|m|1', 'Ren|伦|m|1', 'Cyrus|赛勒斯|m|1', 'Darius|大流士|m|1',
  'Marcus|马库斯|m|1', 'Lucius|卢修斯|m|1', 'Magnus|马格努斯|m|1', 'Emil|埃米尔|m|1', 'Anton|安东|m|1',
  'Stefan|斯特凡|m|1', 'Henrik|亨里克|m|1', 'Niklas|尼克拉斯|m|1', 'Matteo|马泰奥|m|1', 'Marco|马可|m|1',
  'Lorenzo|洛伦佐|m|1', 'Bruno|布鲁诺|m|1', 'Rafael|拉斐尔|m|1', 'Mateo|马特奥|m|1', 'Diego|迭戈|m|1',
  'Lucian|卢西安|m|1', 'Fabian|法比安|m|1', 'Bastian|巴斯蒂安|m|1', 'Cedric|塞德里克|m|1', 'Alaric|阿拉里克|m|1',
  'Conrad|康拉德|m|1', 'Roland|罗兰|m|1', 'Gareth|加雷斯|m|1', 'Percy|珀西|m|1', 'Edwin|埃德温|m|1',
  'Alden|奥尔登|m|1', 'Warren|沃伦|m|1', 'Malcolm|马尔科姆|m|1', 'Duncan|邓肯|m|1', 'Graham|格雷厄姆|m|1',
  'Byron|拜伦|m|1', 'Heath|希思|m|1', 'Sterling|斯特林|m|1', 'Corbin|科尔宾|m|1', 'Quentin|昆汀|m|1',
  // male tier 2
  'Aurelius|奥瑞留斯|m|2', 'Caelum|凯卢姆|m|2', 'Theron|塞隆|m|2', 'Cassian|卡西安|m|2', 'Lysander|莱桑德|m|2',
  'Evander|伊万德|m|2', 'Hadrian|哈德良|m|2', 'Valerian|瓦莱里安|m|2', 'Octavian|屋大维|m|2', 'Sebastian|塞巴斯蒂安|m|2',
  'Balthazar|巴尔塔扎|m|2', 'Oberon|奥伯龙|m|2', 'Orion|奥利安|m|2', 'Seraph|塞拉夫|m|2', 'Kaelen|凯伦|m|2',
  'Vaelen|瓦伦|m|2', 'Corvus|科维斯|m|2', 'Malakor|马拉科|m|2', 'Alistair|阿利斯泰尔|m|2', 'Benedict|本尼迪克特|m|2',
  'Caspar|卡斯帕|m|2', 'Dominic|多米尼克|m|2', 'Ephraim|以法莲|m|2', 'Florian|弗洛里安|m|2', 'Gervais|热尔韦|m|2',
  'Hezekiah|希西家|m|2', 'Isidore|伊西多尔|m|2', 'Jerome|杰罗姆|m|2', 'Leander|利安德|m|2', 'Mordecai|末底改|m|2',
  'Nathaniel|纳撒尼尔|m|2', 'Peregrine|佩里格林|m|2', 'Raphael|拉斐尔|m|2', 'Solomon|所罗门|m|2', 'Tobias|托拜厄斯|m|2',
  'Ulysses|尤利西斯|m|2', 'Vincent|文森特|m|2', 'Willem|威廉|m|2', 'Xavier|泽维尔|m|2', 'Yorick|约里克|m|2',
  'Zephyr|泽菲尔|m|2', 'Azrael|阿兹瑞尔|m|2', 'Damon|达蒙|m|2', 'Enoch|以诺|m|2', 'Faramir|法拉米尔|m|2',
  'Gawain|高文|m|2', 'Halcyon|哈尔西翁|m|2', 'Icarus|伊卡洛斯|m|2', 'Lancelot|兰斯洛特|m|2', 'Morpheus|墨菲斯|m|2',
  // female tier 0
  'Emma|艾玛|f|0', 'Anna|安娜|f|0', 'Lucy|露西|f|0', 'Rose|萝丝|f|0', 'Kate|凯特|f|0',
  'Jane|简|f|0', 'Maya|玛雅|f|0', 'Nora|诺拉|f|0', 'Ella|艾拉|f|0', 'Lily|莉莉|f|0',
  'Iris|艾瑞丝|f|0', 'Cora|科拉|f|0', 'Vera|维拉|f|0', 'Mina|米娜|f|0', 'Nina|妮娜|f|0',
  'Ada|艾达|f|0', 'Eva|伊娃|f|0', 'Mia|米娅|f|0', 'Zoe|佐伊|f|0', 'Lea|莉娅|f|0',
  'Grace|格蕾丝|f|0', 'Claire|克莱尔|f|0', 'Alice|爱丽丝|f|0', 'Clara|克拉拉|f|0', 'Helen|海伦|f|0',
  'Sarah|莎拉|f|0', 'Laura|劳拉|f|0', 'Julia|朱莉娅|f|0', 'Maria|玛丽亚|f|0', 'Diana|戴安娜|f|0',
  'Elena|埃琳娜|f|0', 'Sofia|索菲亚|f|0', 'Chloe|克洛伊|f|0', 'Hazel|黑泽尔|f|0', 'Ruby|鲁比|f|0',
  'Ivy|艾薇|f|0', 'Jade|杰德|f|0', 'June|琼|f|0', 'May|梅|f|0', 'Fay|菲|f|0',
  'Anne|安妮|f|0', 'Beth|贝丝|f|0', 'Tess|苔丝|f|0', 'Ruth|露丝|f|0', 'Joan|琼安|f|0',
  'Eve|夏娃|f|0', 'Joy|乔伊|f|0', 'Hope|霍普|f|0', 'Skye|斯凯|f|0', 'Wren|伦|f|0',
  // female tier 1
  'Freya|芙蕾雅|f|1', 'Astrid|阿斯特丽德|f|1', 'Sylvie|西尔薇|f|1', 'Margot|玛戈|f|1', 'Elise|伊莉丝|f|1',
  'Celine|席琳|f|1', 'Amelie|艾米莉|f|1', 'Noemi|诺艾米|f|1', 'Lydia|莉迪亚|f|1', 'Naomi|娜奥米|f|1',
  'Esther|以斯帖|f|1', 'Miriam|米利暗|f|1', 'Phoebe|菲比|f|1', 'Daphne|达芙妮|f|1', 'Selene|塞勒涅|f|1',
  'Thalia|塔莉亚|f|1', 'Camille|卡米尔|f|1', 'Colette|科莱特|f|1', 'Vivian|薇薇安|f|1', 'Giselle|吉赛尔|f|1',
  'Bianca|比安卡|f|1', 'Chiara|基娅拉|f|1', 'Lucia|露西亚|f|1', 'Helena|海伦娜|f|1', 'Valeria|瓦莱丽亚|f|1',
  'Ingrid|英格丽德|f|1', 'Sigrid|西格丽德|f|1', 'Katrin|卡特琳|f|1', 'Greta|格蕾塔|f|1', 'Heidi|海蒂|f|1',
  'Sasha|萨莎|f|1', 'Anya|安雅|f|1', 'Kira|基拉|f|1', 'Vera|维拉|f|1', 'Maren|马伦|f|1',
  'Tessa|泰莎|f|1', 'Rowena|罗伊娜|f|1', 'Gemma|杰玛|f|1', 'Maeve|梅芙|f|1', 'Fiona|菲奥娜|f|1',
  'Brynn|布林|f|1', 'Sloane|斯隆|f|1', 'Quinn|奎因|f|1', 'Avery|埃弗里|f|1', 'Harper|哈珀|f|1',
  'Arden|阿登|f|1', 'Briar|布莱尔|f|1', 'Blair|布莱尔|f|1', 'Haven|黑文|f|1', 'Linden|林登|f|1',
  'Willa|薇拉|f|1', 'Flora|芙罗拉|f|1', 'Viola|维奥拉|f|1', 'Dahlia|达莉亚|f|1', 'Zinnia|齐妮亚|f|1',
  'Stella|斯特拉|f|1', 'Luna|露娜|f|1', 'Nova|诺娃|f|1', 'Lyra|莱拉|f|1', 'Vesper|维斯珀|f|1',
  // female tier 2
  'Aurelia|奥瑞莉亚|f|2', 'Caelia|凯莉娅|f|2', 'Seraphina|塞拉菲娜|f|2', 'Evangeline|伊万杰琳|f|2',
  'Celeste|塞莱斯特|f|2', 'Isolde|伊索尔德|f|2', 'Morgana|莫甘娜|f|2', 'Guinevere|桂妮薇儿|f|2',
  'Ophelia|奥菲莉亚|f|2', 'Cordelia|科迪莉亚|f|2', 'Portia|鲍西亚|f|2', 'Desdemona|苔丝狄蒙娜|f|2',
  'Titania|蒂塔妮亚|f|2', 'Persephone|珀耳塞福涅|f|2', 'Calliope|卡利俄珀|f|2', 'Artemis|阿尔忒弥斯|f|2',
  'Cassandra|卡珊德拉|f|2', 'Ariadne|阿里阿德涅|f|2', 'Hermione|赫敏|f|2', 'Penelope|佩内洛普|f|2',
  'Melisande|梅丽桑德|f|2', 'Eulalia|尤拉莉亚|f|2', 'Laverna|拉维娜|f|2', 'Nocturna|诺克图娜|f|2',
  'Odette|奥黛特|f|2', 'Ravenna|拉文纳|f|2', 'Sabrina|萨布丽娜|f|2', 'Theodora|西奥多拉|f|2',
  'Ursula|厄休拉|f|2', 'Veronica|维罗妮卡|f|2', 'Xanthia|赞西亚|f|2', 'Yseult|伊索特|f|2',
  'Zenobia|芝诺比娅|f|2', 'Anastasia|阿纳斯塔西娅|f|2', 'Bellatrix|贝拉特里克斯|f|2', 'Cressida|克雷西达|f|2',
  'Delphine|德尔菲娜|f|2', 'Esmeralda|埃斯梅拉达|f|2', 'Fiammetta|菲亚梅塔|f|2', 'Genevieve|吉纳维芙|f|2',
  'Hesperia|赫斯佩里亚|f|2', 'Iphigenia|伊菲革涅亚|f|2', 'Jocelyn|乔斯林|f|2', 'Linnea|林奈娅|f|2',
  'Mirabel|米拉贝尔|f|2', 'Narcissa|纳西莎|f|2', 'Octavia|屋大薇娅|f|2', 'Philomena|菲洛梅娜|f|2',
  'Quintessa|昆蒂莎|f|2', 'Rosalind|罗莎琳德|f|2', 'Sylphie|西尔菲|f|2', 'Valkyrie|瓦尔基里|f|2',
  // neutral
  'Robin|罗宾|n|0', 'Sage|塞奇|n|1', 'River|里弗|n|1', 'Ash|阿什|n|1', 'Morgan|摩根|n|0',
  'Ellis|埃利斯|n|1', 'Remy|雷米|n|1', 'Soren|索伦|n|1', 'Shiloh|夏洛|n|1', 'Marlowe|马洛|n|1',
  'Emery|埃默里|n|1', 'Indigo|英迪戈|n|2', 'Onyx|奥尼克斯|n|2', 'Sol|索尔|n|1', 'Nyx|尼克斯|n|2',
  'Echo|艾柯|n|1', 'Sable|赛布尔|n|2', 'Lark|拉克|n|1', 'Kestrel|凯斯特|n|2', 'Aster|阿斯特|n|2',
  'Clair|克莱尔|n|0', 'Noel|诺埃尔|n|0', 'Ariel|阿里尔|n|1', 'Gabriel|加百列|n|1', 'Rory|罗里|n|1',
  'Finley|芬利|n|1', 'Tatum|塔图姆|n|1', 'Reese|里斯|n|1', 'Shay|谢伊|n|1', 'Wynn|温|n|2',
];

function parseForeignList(raw: string[], withGender: boolean): ForeignNameEntry[] {
  const seen = new Set<string>();
  const out: ForeignNameEntry[] = [];
  for (const row of raw) {
    const parts = row.split('|');
    const en = parts[0]?.trim();
    const zh = parts[1]?.trim();
    if (!en || !zh) continue;
    const key = `${en.toLowerCase()}|${zh}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (withGender) {
      const g = (parts[2] as CharGender) || 'n';
      const tier = (Number(parts[3]) as 0 | 1 | 2) || 0;
      out.push({ en, zh, g, tier });
    } else {
      const tier = (Number(parts[2]) as 0 | 1 | 2) || 0;
      out.push({ en, zh, tier });
    }
  }
  return out;
}

const WESTERN_SURNAMES: ForeignNameEntry[] = parseForeignList(WESTERN_SURNAMES_RAW, false);
const WESTERN_GIVEN: ForeignNameEntry[] = parseForeignList(WESTERN_GIVEN_RAW, true);

// ============================================================================
// 6. 克苏鲁 / 维多利亚诡秘（1880-1930 英美老派调查员/学者/贵族）
// ============================================================================

const CTHULHU_SURNAMES_RAW = [
  // tier 0: 老派常见英美姓
  'Carter|卡特|0', 'Ward|沃德|0', 'Hall|霍尔|0', 'Derby|德比|0', 'Gilman|吉尔曼|0',
  'Marsh|马什|0', 'Waite|韦特|0', 'Olmstead|奥姆斯特德|0', 'Wilmarth|威尔马斯|0', 'West|韦斯特|0',
  'Blake|布莱克|0', 'Peaslee|皮斯利|0', 'Dyer|戴尔|0', 'Danforth|丹福斯|0', 'Lake|莱克|0',
  'Upton|厄普顿|0', 'Brown|布朗|0', 'Clark|克拉克|0', 'Wright|赖特|0', 'Stone|斯通|0',
  'Turner|特纳|0', 'Parker|帕克|0', 'Adams|亚当斯|0', 'Baker|贝克|0', 'Scott|斯科特|0',
  'Evans|埃文斯|0', 'Grant|格兰特|0', 'Hayes|海斯|0', 'Price|普莱斯|0', 'Ford|福特|0',
  'Cole|科尔|0', 'Bell|贝尔|0', 'Reid|里德|0', 'Ross|罗斯|0', 'Shaw|肖|0',
  'King|金|0', 'Wood|伍德|0', 'Hill|希尔|0', 'Reed|里德|0', 'Cook|库克|0',
  'Gray|格雷|0', 'Hunt|亨特|0', 'Webb|韦布|0', 'Lane|莱恩|0', 'Burns|伯恩斯|0',
  'Moore|摩尔|0', 'Cross|克罗斯|0', 'Mason|梅森|0', 'Foster|福斯特|0', 'Bennett|贝内特|0',
  // tier 1: 维多利亚学者/新英格兰世家姓
  'Armitage|阿米蒂奇|1', 'Blackwood|布莱克伍德|1', 'Ashford|阿什福德|1', 'Pemberton|彭伯顿|1',
  'Whitaker|惠特克|1', 'Lancaster|兰开斯特|1', 'Winters|温特斯|1', 'Crowley|克劳利|1',
  'Moretti|莫雷蒂|1', 'Derbyshire|德比郡|1', 'Whateley|沃特利|1', 'Bishop|毕晓普|1',
  'Rice|赖斯|1', 'Morgan|摩根|1', 'Angell|安吉尔|1', 'Thurston|瑟斯顿|1', 'Johansen|约翰森|1',
  'Legrasse|勒格拉斯|1', 'Webb|韦布|1', 'Muir|缪尔|1', 'Curwen|柯文|1', 'Willett|威利特|1',
  'Pickman|皮克曼|1', 'Akeley|阿克利|1', 'Noyes|诺伊斯|1', 'Boudreau|布德罗|1', 'Hawthorne|霍桑|1',
  'Endicott|恩迪科特|1', 'Winthrop|温思罗普|1', 'Bradford|布拉德福德|1', 'Mather|马瑟|1', 'Cabot|卡博特|1',
  'Lowell|洛厄尔|1', 'Saltonstall|索尔顿斯托尔|1', 'Peabody|皮博迪|1', 'Aldrich|奥尔德里奇|1',
  'Holloway|霍洛韦|1', 'Caldwell|考德威尔|1', 'Kensington|肯辛顿|1', 'Hargreaves|哈格里夫斯|1',
  'Montague|蒙塔古|1', 'Cavendish|卡文迪什|1', 'Beresford|贝雷斯福德|1', 'Cunningham|坎宁安|1',
  'MacAllister|麦卡利斯特|1', 'Fitzgerald|菲茨杰拉德|1', 'O’Malley|奥马利|1', 'Gallagher|加拉格尔|1',
  'Kowalski|科瓦尔斯基|1', 'Novak|诺瓦克|1', 'Richter|里希特|1', 'Hoffmann|霍夫曼|1',
  'Stein|施泰因|1', 'Vogel|沃格尔|1', 'Keller|凯勒|1', 'Bergman|伯格曼|1',
  'Lindqvist|林德奎斯特|1', 'Haldane|霍尔丹|1', 'Chalmers|查默斯|1', 'Campbell|坎贝尔|1',
  'Balfour|贝尔福|1', 'Graham|格雷厄姆|1', 'Sinclair|辛克莱|1', 'Davenport|达文波特|1',
  'Pendleton|彭德尔顿|1', 'Thornton|桑顿|1', 'Sutton|萨顿|1', 'Norton|诺顿|1',
  'Morton|莫顿|1', 'Eaton|伊顿|1', 'Dalton|道尔顿|1', 'Clayton|克莱顿|1',
  'Barton|巴顿|1', 'Waverly|韦弗利|1', 'Winslow|温斯洛|1', 'Lockwood|洛克伍德|1',
  // tier 2: 秘学/古堡/衰败贵族姓
  'De la Poer|德拉波尔|2', 'Jermyn|杰明|2', 'West|韦斯特|2', 'Tillinghast|蒂林哈斯特|2',
  'St. John|圣约翰|2', 'Ravenscroft|雷文斯克罗夫特|2', 'Abernathy|阿伯内西|2', 'Baskerville|巴斯克维尔|2',
  'Grimshaw|格里姆肖|2', 'Hallowell|哈洛韦尔|2', 'Penhallow|彭哈洛|2', 'Redcliffe|雷德克利夫|2',
  'Stanhope|斯坦霍普|2', 'Templeton|坦普尔顿|2', 'Trelawney|特里劳尼|2', 'Valken|瓦尔肯|2',
  'Wexford|韦克斯福德|2', 'Whitmore|惠特莫尔|2', 'Aldridge|奥尔德里奇|2', 'Ashworth|阿什沃思|2',
  'Beaumont|博蒙特|2', 'Carlisle|卡莱尔|2', 'Devereux|德弗勒|2', 'Eldridge|埃尔德里奇|2',
  'Fairfax|费尔法克斯|2', 'Gresham|格雷沙姆|2', 'Harcourt|哈考特|2', 'Kerrigan|克里根|2',
  'Langford|兰福德|2', 'Lovelace|洛夫莱斯|2', 'Manderley|曼德利|2', 'Nightingale|南丁格尔|2',
  'Osgood|奥斯古德|2', 'Pembrook|彭布鲁克|2', 'Prescott|普雷斯科特|2', 'Quincy|昆西|2',
  'Ravenswood|雷文斯伍德|2', 'Rosenthal|罗森塔尔|2', 'Sovereign|索弗林|2', 'Underwood|安德伍德|2',
  'Vanderbilt|范德比尔特|2', 'Westbrook|韦斯特布鲁克|2', 'Wycliffe|威克利夫|2', 'Delacroix|德拉克洛瓦|2',
  'Deschamps|德尚|2', 'Dumont|杜蒙|2', 'Gauthier|戈蒂埃|2', 'Laforge|拉福日|2',
  'Lemaire|勒梅尔|2', 'Moreau|莫罗|2', 'Pelletier|佩尔蒂埃|2', 'Renaud|勒诺|2',
  'Rousseau|卢梭|2', 'Valentin|瓦朗坦|2', 'Vermeer|维米尔|2', 'Van der Berg|范德伯格|2',
  'Cattaneo|卡塔内奥|2', 'Ferretti|费雷蒂|2', 'Galli|加利|2', 'Marchetti|马尔凯蒂|2',
  'Rinaldi|里纳尔迪|2', 'Visconti|维斯孔蒂|2', 'Alberti|阿尔贝蒂|2', 'Bellini|贝利尼|2',
  'Conti|孔蒂|2', 'Fornari|福尔纳里|2', 'Karas|卡拉斯|2', 'Vlk|弗尔克|2',
  'Ziegler|齐格勒|2', 'Bauer|鲍尔|2', 'Falkenberg|法尔肯伯格|2', 'Gruber|格鲁伯|2',
  'Hartmann|哈特曼|2', 'Jäger|耶格尔|2', 'Krauss|克劳斯|2', 'Neumann|诺伊曼|2',
  'Schreiber|施赖伯|2', 'Weiss|魏斯|2', 'Zimmermann|齐默曼|2', 'Smyth|史密斯|2',
  'Fenwick|芬威克|2', 'Garrick|加里克|2', 'Ironside|艾恩赛德|2', 'Farraday|法拉第|2',
];

const CTHULHU_GIVEN_RAW = [
  // male tier 0 (1880-1930 典型男名)
  'Edward|爱德华|m|0', 'Arthur|亚瑟|m|0', 'Howard|霍华德|m|0', 'Henry|亨利|m|0',
  'Charles|查尔斯|m|0', 'Walter|沃尔特|m|0', 'Thomas|托马斯|m|0', 'Frederick|弗雷德里克|m|0',
  'Victor|维克多|m|0', 'Samuel|塞缪尔|m|0', 'Herbert|赫伯特|m|0', 'Clarence|克拉伦斯|m|0',
  'George|乔治|m|0', 'William|威廉|m|0', 'James|詹姆斯|m|0', 'John|约翰|m|0',
  'Robert|罗伯特|m|0', 'Joseph|约瑟夫|m|0', 'Albert|阿尔伯特|m|0', 'Frank|弗兰克|m|0',
  'Harold|哈罗德|m|0', 'Paul|保罗|m|0', 'Raymond|雷蒙德|m|0', 'Richard|理查德|m|0',
  'Ernest|欧内斯特|m|0', 'Alfred|阿尔弗雷德|m|0', 'Edwin|埃德温|m|0', 'Ralph|拉尔夫|m|0',
  'Stanley|斯坦利|m|0', 'Norman|诺曼|m|0', 'Edgar|埃德加|m|0', 'Francis|弗朗西斯|m|0',
  'Leonard|伦纳德|m|0', 'Gilbert|吉尔伯特|m|0', 'Hugh|休|m|0', 'Martin|马丁|m|0',
  'Philip|菲利普|m|0', 'Stephen|斯蒂芬|m|0', 'Lawrence|劳伦斯|m|0', 'Kenneth|肯尼斯|m|0',
  // male tier 1
  'Randolph|伦道夫|m|1', 'Derrick|德里克|m|1', 'Cecil|塞西尔|m|1', 'Cyril|西里尔|m|1',
  'Rupert|鲁珀特|m|1', 'Basil|巴兹尔|m|1', 'Neville|内维尔|m|1', 'Lionel|莱昂内尔|m|1',
  'Horace|霍勒斯|m|1', 'Reginald|雷金纳德|m|1', 'Archibald|阿奇博尔德|m|1', 'Oswald|奥斯瓦尔德|m|1',
  'Percival|珀西瓦尔|m|1', 'Algernon|阿尔杰农|m|1', 'Nigel|奈杰尔|m|1', 'Clive|克莱夫|m|1',
  'Giles|贾尔斯|m|1', 'Malcolm|马尔科姆|m|1', 'Alistair|阿利斯泰尔|m|1', 'Graham|格雷厄姆|m|1',
  'Duncan|邓肯|m|1', 'Bertram|伯特伦|m|1', 'Clifford|克利福德|m|1', 'Clyde|克莱德|m|1',
  'Milton|米尔顿|m|1', 'Warren|沃伦|m|1', 'Chester|切斯特|m|1', 'Everett|埃弗雷特|m|1',
  'Lester|莱斯特|m|1', 'Melvin|梅尔文|m|1', 'Orville|奥维尔|m|1', 'Wilbur|威尔伯|m|1',
  'Vernon|弗农|m|1', 'Roland|罗兰|m|1', 'Edmund|埃德蒙|m|1', 'Julian|朱利安|m|1',
  'Sebastian|塞巴斯蒂安|m|1', 'Theodore|西奥多|m|1', 'Nathaniel|纳撒尼尔|m|1', 'Silas|塞拉斯|m|1',
  'Ezra|埃兹拉|m|1', 'Elias|伊莱亚斯|m|1', 'Gideon|基甸|m|1', 'Abraham|亚伯拉罕|m|1',
  // male tier 2
  'Bartholomew|巴塞洛缪|m|2', 'Augustus|奥古斯都|m|2', 'Ambrose|安布罗斯|m|2', 'Balthazar|巴尔塔扎|m|2',
  'Cornelius|科尼利厄斯|m|2', 'Ephraim|以法莲|m|2', 'Ezekiel|以西结|m|2', 'Gideon|基甸|m|2',
  'Ignatius|伊格纳修斯|m|2', 'Jedediah|耶底底亚|m|2', 'Lazarus|拉撒路|m|2', 'Malachi|玛拉基|m|2',
  'Mordecai|末底改|m|2', 'Nebuchadnezzar|尼布|m|2', 'Obadiah|俄巴底亚|m|2', 'Phineas|菲尼亚斯|m|2',
  'Ptolemy|托勒密|m|2', 'Roderick|罗德里克|m|2', 'Severus|西弗勒斯|m|2', 'Thaddeus|萨迪厄斯|m|2',
  'Ulysses|尤利西斯|m|2', 'Vesper|维斯珀|m|2', 'Zachariah|撒迦利亚|m|2', 'Anselm|安瑟伦|m|2',
  'Bram|布拉姆|m|2', 'Corvus|科维斯|m|2', 'Dorian|多里安|m|2', 'Erasmus|伊拉斯谟|m|2',
  'Faustus|浮士德|m|2', 'Gervais|热尔韦|m|2', 'Hieronymus|希罗尼穆斯|m|2', 'Isidore|伊西多尔|m|2',
  'Johann|约翰恩|m|2', 'Kaspar|卡斯帕|m|2', 'Leopold|利奥波德|m|2', 'Maximilian|马克西米连|m|2',
  'Nikodemus|尼哥底母|m|2', 'Octavius|屋大维|m|2', 'Peregrine|佩里格林|m|2', 'Quentin|昆汀|m|2',
  // female tier 0
  'Evelyn|伊芙琳|f|0', 'Beatrice|比阿特丽斯|f|0', 'Clara|克拉拉|f|0', 'Margaret|玛格丽特|f|0',
  'Alice|爱丽丝|f|0', 'Eleanor|埃莉诺|f|0', 'Grace|格蕾丝|f|0', 'Florence|弗洛伦斯|f|0',
  'Sylvia|西尔维娅|f|0', 'Mary|玛丽|f|0', 'Helen|海伦|f|0', 'Dorothy|多萝西|f|0',
  'Ruth|露丝|f|0', 'Elizabeth|伊丽莎白|f|0', 'Frances|弗朗西丝|f|0', 'Lillian|莉莲|f|0',
  'Mildred|米尔德里德|f|0', 'Edith|伊迪丝|f|0', 'Ethel|埃塞尔|f|0', 'Martha|玛莎|f|0',
  'Hazel|黑泽尔|f|0', 'Irene|艾琳|f|0', 'Agnes|艾格尼丝|f|0', 'Louise|路易丝|f|0',
  'Catherine|凯瑟琳|f|0', 'Rose|萝丝|f|0', 'Mabel|梅布尔|f|0', 'Bertha|伯莎|f|0',
  'Gladys|格拉迪斯|f|0', 'Marion|玛丽恩|f|0', 'Violet|维奥莱特|f|0', 'Elsie|埃尔西|f|0',
  // female tier 1
  'Astrid|阿斯特丽德|f|1', 'Lydia|莉迪亚|f|1', 'Miriam|米利暗|f|1', 'Esther|以斯帖|f|1',
  'Adelaide|阿德莱德|f|1', 'Genevieve|吉纳维芙|f|1', 'Josephine|约瑟芬|f|1', 'Clementine|克莱门汀|f|1',
  'Constance|康斯坦丝|f|1', 'Prudence|普鲁登丝|f|1', 'Winifred|温妮弗雷德|f|1', 'Millicent|米莉森特|f|1',
  'Helena|海伦娜|f|1', 'Lucille|露西尔|f|1', 'Vivian|薇薇安|f|1', 'Claudia|克劳迪娅|f|1',
  'Cecilia|塞西莉亚|f|1', 'Cordelia|科迪莉亚|f|1', 'Harriet|哈丽特|f|1', 'Eugenia|尤金妮亚|f|1',
  'Adele|阿黛尔|f|1', 'Beryl|贝丽尔|f|1', 'Doris|多丽丝|f|1', 'Enid|伊妮德|f|1',
  'Imogen|伊莫金|f|1', 'Maude|莫德|f|1', 'Nora|诺拉|f|1', 'Sybil|西比尔|f|1',
  'Vera|维拉|f|1', 'Gwendolyn|格温多琳|f|1', 'Rosamund|罗莎蒙德|f|1', 'Beatrix|贝阿特丽克斯|f|1',
  // female tier 2
  'Asenath|阿斯纳特|f|2', 'Lavinia|拉维妮亚|f|2', 'Keziah|基兹娅|f|2', 'Drusilla|德鲁西拉|f|2',
  'Hester|海斯特|f|2', 'Bathsheba|拔示巴|f|2', 'Hepzibah|赫普齐巴|f|2', 'Melisande|梅丽桑德|f|2',
  'Morgana|莫甘娜|f|2', 'Nocturna|诺克图娜|f|2', 'Ophelia|奥菲莉亚|f|2', 'Pandora|潘多拉|f|2',
  'Persephone|珀耳塞福涅|f|2', 'Ravenna|拉文纳|f|2', 'Salome|莎乐美|f|2', 'Seraphina|塞拉菲娜|f|2',
  'Tabitha|塔比莎|f|2', 'Theodora|西奥多拉|f|2', 'Ursula|厄休拉|f|2', 'Wilhelmina|威廉明娜|f|2',
  'Zenobia|芝诺比娅|f|2', 'Carmilla|卡米拉|f|2', 'Lenore|莱诺尔|f|2', 'Annabel|安娜贝尔|f|2',
  'Isolde|伊索尔德|f|2', 'Eulalia|尤拉莉亚|f|2', 'Magdalene|玛格达琳|f|2', 'Philomena|菲洛梅娜|f|2',
  // extra authentic 1880-1930 Anglo-American/European names
  'Augusta|奥古斯塔|f|1', 'Matilda|玛蒂尔达|f|1', 'Beatrix|贝阿特丽克斯|f|1', 'Emmeline|埃米琳|f|1',
  'Lavinia|拉维妮亚|f|1', 'Minnie|明妮|f|0', 'Pearl|珀尔|f|0', 'Bessie|贝西|f|0',
  'Nellie|内莉|f|0', 'Cora|科拉|f|0', 'Ida|艾达|f|0', 'Hattie|哈蒂|f|0',
  'Arnold|阿诺德|m|0', 'Bernard|伯纳德|m|0', 'Calvin|卡尔文|m|0', 'Donald|唐纳德|m|0',
  'Elmer|埃尔默|m|0', 'Frederick|弗雷德里克|m|0', 'Gordon|戈登|m|0', 'Harvey|哈维|m|0',
  'Irving|欧文|m|1', 'Jasper|贾斯珀|m|1', 'Lewis|路易斯|m|0', 'Morris|莫里斯|m|0',
  'Nicholas|尼古拉斯|m|0', 'Oliver|奥利弗|m|0', 'Preston|普雷斯顿|m|1', 'Sidney|西德尼|m|0',
  'Timothy|蒂莫西|m|0', 'Vincent|文森特|m|0', 'Wesley|韦斯利|m|1', 'Edgar|埃德加|m|0',
];

const CTHULHU_SURNAMES: ForeignNameEntry[] = parseForeignList(CTHULHU_SURNAMES_RAW, false);
const CTHULHU_GIVEN: ForeignNameEntry[] = parseForeignList(CTHULHU_GIVEN_RAW, true);

const CTHULHU_TITLES: StyledPhraseEntry[] = [
  { text: '旧书商', mood: 'scholar', en: 'The Antiquarian' },
  { text: '密大讲师', mood: 'scholar', en: 'Miskatonic Fellow' },
  { text: '守钟人', mood: 'eerie', en: 'The Bellkeeper' },
  { text: '验尸官', mood: 'sharp', en: 'The Coroner' },
  { text: '夜航者', mood: 'aloof', en: 'Night Voyager' },
  { text: '梦境学者', mood: 'eerie', en: 'Oneironaut' },
  { text: '残卷抄写员', mood: 'scholar', en: 'Scribe of Ashes' },
  { text: '孤灯修士', mood: 'aloof', en: 'Brother of the Lamp' },
  { text: '雾港侦探', mood: 'everyday', en: 'Fog-Port Sleuth' },
  { text: '精神病院医师', mood: 'scholar', en: 'Alienist' },
  { text: '解剖学助理', mood: 'eerie', en: 'Prosector' },
  { text: '星象观测者', mood: 'aloof', en: 'Stargazer' },
  { text: '航海志编辑', mood: 'everyday', en: 'Logbook Editor' },
  { text: '古董鉴定师', mood: 'scholar', en: 'Curator' },
  { text: '电报译码员', mood: 'sharp', en: 'Cipher Clerk' },
  { text: '教堂执事', mood: 'everyday', en: 'The Sexton' },
  { text: '墓园守夜人', mood: 'eerie', en: 'Gravekeeper' },
  { text: '遗嘱执行人', mood: 'everyday', en: 'Executor' },
  { text: '民俗采集者', mood: 'scholar', en: 'Folklorist' },
  { text: '银匙社成员', mood: 'aloof', en: 'Silver Key Initiate' },
  { text: '白鸦通信员', mood: 'sharp', en: 'White Raven' },
  { text: '深潜见证者', mood: 'eerie', en: 'Deep Witness' },
  { text: '沉船打捞人', mood: 'sharp', en: 'Salvager' },
  { text: '钟表匠', mood: 'everyday', en: 'Horologist' },
  { text: '标本制作师', mood: 'eerie', en: 'Taxidermist' },
  { text: '失眠作家', mood: 'eerie', en: 'Insomniac' },
  { text: '博物学家', mood: 'scholar', en: 'Naturalist' },
  { text: '极地探险家', mood: 'sharp', en: 'Polar Explorer' },
  { text: '暗房摄影师', mood: 'aloof', en: 'Daguerreotypist' },
  { text: '档案管理员', mood: 'scholar', en: 'Archivist' },
  { text: '盲眼调音师', mood: 'eerie', en: 'Blind Tuner' },
  { text: '旧港引水员', mood: 'everyday', en: 'Harbor Pilot' },
  { text: '灯塔值守者', mood: 'aloof', en: 'Lighthouse Keeper' },
  { text: '矿脉勘探师', mood: 'everyday', en: 'Surveyor' },
  { text: '修道院藏书官', mood: 'scholar', en: 'Abbey Librarian' },
  { text: '黄衣读者', mood: 'eerie', en: 'Reader in Yellow' },
  { text: '无声证人', mood: 'eerie', en: 'Silent Witness' },
  { text: '雾中牧师', mood: 'aloof', en: 'Vicar in the Mist' },
  { text: '炼金学徒', mood: 'scholar', en: 'Alchemical Adept' },
  { text: '秘文破译者', mood: 'sharp', en: 'Cryptographer' },
  { text: '药剂调配师', mood: 'everyday', en: 'Apothecary' },
  { text: '铁路巡检员', mood: 'everyday', en: 'Rail Inspector' },
  { text: '保险理赔调查员', mood: 'everyday', en: 'Claims Investigator' },
  { text: '灰鸽信使', mood: 'aloof', en: 'Grey Courier' },
  { text: '黑猫旅店常客', mood: 'eerie', en: 'Tavern Regular' },
  { text: '铜镜收藏家', mood: 'eerie', en: 'Mirror Collector' },
  { text: '旧地图画师', mood: 'scholar', en: 'Cartographer' },
  { text: '考古助教', mood: 'scholar', en: 'Field Archaeologist' },
  { text: '海难幸存者', mood: 'eerie', en: 'Sole Survivor' },
  { text: '私人家庭教师', mood: 'everyday', en: 'Governess' },
  { text: '法庭速记员', mood: 'everyday', en: 'Stenographer' },
  { text: '警署档案员', mood: 'everyday', en: 'Precinct Clerk' },
  { text: '私人律师', mood: 'sharp', en: 'Solicitor' },
  { text: '夜班记者', mood: 'sharp', en: 'Night Reporter' },
  { text: '植物学教授', mood: 'scholar', en: 'Botanist' },
  { text: '天文台助手', mood: 'aloof', en: 'Observatory Aide' },
  { text: '神秘学票友', mood: 'eerie', en: 'Occultist' },
  { text: '通灵沙龙主持', mood: 'eerie', en: 'Medium' },
  { text: '退伍上尉', mood: 'sharp', en: 'Retired Captain' },
  { text: '流亡爵士', mood: 'aloof', en: 'Exiled Baronet' },
  { text: '修书匠', mood: 'scholar', en: 'Bookbinder' },
  { text: '铅字排印工', mood: 'everyday', en: 'Typesetter' },
  { text: '大提琴手', mood: 'aloof', en: 'Cellist' },
  { text: '肖像画家', mood: 'aloof', en: 'Portraitist' },
  { text: '古币商', mood: 'everyday', en: 'Numismatist' },
  { text: '典当行掌柜', mood: 'everyday', en: 'Pawnbroker' },
  { text: '海事法官', mood: 'sharp', en: 'Admiralty Judge' },
  { text: '殖民地医师', mood: 'sharp', en: 'Colonial Surgeon' },
  { text: '毒理学者', mood: 'eerie', en: 'Toxicologist' },
  { text: '催眠师', mood: 'eerie', en: 'Mesmerist' },
  { text: '风琴手', mood: 'aloof', en: 'Organist' },
  { text: '猎犬驯养师', mood: 'sharp', en: 'Houndmaster' },
  { text: '守夜巡警', mood: 'everyday', en: 'Night Constable' },
  { text: '邮轮二副', mood: 'everyday', en: 'Second Mate' },
  { text: '博物馆守卫', mood: 'everyday', en: 'Gallery Guard' },
  { text: '煤气灯夫', mood: 'everyday', en: 'Lamplighter' },
  { text: '孤儿院院长', mood: 'everyday', en: 'Matron' },
  { text: '私家侦探', mood: 'sharp', en: 'Private Inquiry' },
  { text: '星界旅人', mood: 'aloof', en: 'Astral Wanderer' },
  { text: '深海测绘师', mood: 'eerie', en: 'Hydrographer' },
];

// ============================================================================
// 7. 日系 / 轻小说（260+ 真实姓氏 + 280+ 真实男女/中性汉字名，均带罗马音）
// ============================================================================

const JAPANESE_SURNAMES_RAW = [
  // tier 0: 日本高频常见大姓
  '佐藤|Sato|0', '铃木|Suzuki|0', '高桥|Takahashi|0', '田中|Tanaka|0', '伊藤|Ito|0',
  '渡边|Watanabe|0', '山本|Yamamoto|0', '中村|Nakamura|0', '小林|Kobayashi|0', '加藤|Kato|0',
  '吉田|Yoshida|0', '山田|Yamada|0', '佐佐木|Sasaki|0', '山口|Yamaguchi|0', '松本|Matsumoto|0',
  '井上|Inoue|0', '木村|Kimura|0', '林|Hayashi|0', '斋藤|Saito|0', '清水|Shimizu|0',
  '山崎|Yamazaki|0', '森|Mori|0', '池田|Ikeda|0', '桥本|Hashimoto|0', '阿部|Abe|0',
  '石川|Ishikawa|0', '山下|Yamashita|0', '中岛|Nakajima|0', '石井|Ishii|0', '小川|Ogawa|0',
  '前田|Maeda|0', '冈田|Okada|0', '长谷川|Hasegawa|0', '藤田|Fujita|0', '后藤|Goto|0',
  '近藤|Kondo|0', '村上|Murakami|0', '远藤|Endo|0', '青木|Aoki|0', '坂本|Sakamoto|0',
  '藤井|Fujii|0', '西村|Nishimura|0', '福田|Fukuda|0', '太田|Ota|0', '三浦|Miura|0',
  '冈本|Okamoto|0', '松田|Matsuda|0', '中川|Nakagawa|0', '中野|Nakano|0', '原田|Harada|0',
  '小野|Ono|0', '田村|Tamura|0', '竹内|Takeuchi|0', '金子|Kaneko|0', '和田|Wada|0',
  '中山|Nakayama|0', '石田|Ishida|0', '上田|Ueda|0', '森田|Morita|0', '原|Hara|0',
  // tier 1: 自然耐看日系姓
  '柴田|Shibata|1', '酒井|Sakai|1', '工藤|Kudo|1', '横山|Yokoyama|1', '宫崎|Miyazaki|1',
  '宫本|Miyamoto|1', '内田|Uchida|1', '高木|Takagi|1', '安藤|Ando|1', '谷口|Taniguchi|1',
  '大野|Ono|1', '丸山|Maruyama|1', '今井|Imai|1', '河野|Kono|1', '藤本|Fujimoto|1',
  '村田|Murata|1', '武田|Takeda|1', '上野|Ueno|1', '杉山|Sugiyama|1', '增田|Masuda|1',
  '平野|Hirano|1', '大冢|Otsuka|1', '千叶|Chiba|1', '久保|Kubo|1', '松井|Matsui|1',
  '岩崎|Iwasaki|1', '樱井|Sakurai|1', '木下|Kinoshita|1', '野口|Noguchi|1', '松尾|Matsuo|1',
  '野村|Nomura|1', '菊地|Kikuchi|1', '佐野|Sano|1', '大西|Onishi|1', '杉本|Sugimoto|1',
  '新井|Arai|1', '滨田|Hamada|1', '黑田|Kuroda|1', '松原|Matsubara|1', '矢野|Yano|1',
  '古川|Furukawa|1', '北村|Kitamura|1', '望月|Mochizuki|1', '星野|Hoshino|1', '水野|Mizuno|1',
  '浅野|Asano|1', '川村|Kawamura|1', '早川|Hayakawa|1', '长野|Nagano|1', '西田|Nishida|1',
  '吉川|Yoshikawa|1', '松下|Matsushita|1', '石黑|Ishiguro|1', '石原|Ishihara|1', '森本|Morimoto|1',
  '竹田|Takeda|1', '平田|Hirata|1', '小岛|Kojima|1', '小田|Oda|1', '片山|Katayama|1',
  '高田|Takada|1', '永井|Nagai|1', '津田|Tsuda|1', '川岛|Kawashima|1', '川口|Kawaguchi|1',
  '白石|Shiraishi|1', '黑木|Kuroki|1', '青山|Aoyama|1', '赤松|Akamatsu|1', '佐伯|Saeki|1',
  '桐生|Kiryu|1', '结城|Yuki|1', '水谷|Mizutani|1', '秋山|Akiyama|1', '相泽|Aizawa|1',
  '羽田|Haneda|1', '椎名|Shiina|1', '速水|Hayami|1', '立花|Tachibana|1', '日向|Hyuga|1',
  '浅井|Asai|1', '须藤|Sudo|1', '成田|Narita|1', '佐仓|Sakura|1', '筱原|Shinohara|1',
  '栗原|Kurihara|1', '萩原|Hagiwara|1', '藤原|Fujiwara|1', '松浦|Matsuura|1', '长田|Nagata|1',
  '五十岚|Igarashi|1', '长谷|Hase|1', '神谷|Kamiya|1', '沢田|Sawada|1', '奥村|Okumura|1',
  '大森|Omori|1', '川上|Kawakami|1', '吉野|Yoshino|1', '夏目|Natsume|1', '二阶堂|Nikaido|1',
  '北条|Hojo|1', '真田|Sanada|1', '上杉|Uesugi|1', '黑川|Kurokawa|1', '宫内|Miyauchi|1',
  '松村|Matsumura|1', '饭田|Iida|1', '荒木|Araki|1', '小池|Koike|1', '川原|Kawahara|1',
  // tier 2: 轻小说/古典/清雅日式姓
  '月咏|Tsukuyomi|2', '神代|Kamishiro|2', '朝雾|Asagiri|2', '夕雾|Yugiri|2', '白鸟|Shiratori|2',
  '黑羽|Kuroba|2', '绯宫|Himiya|2', '冰室|Himuro|2', '霜月|Shimotsuki|2', '如月|Kisaragi|2',
  '弥生|Yayoi|2', '卯月|Uzuki|2', '水无月|Minazuki|2', '神无月|Kannazuki|2', '长月|Nagatsuki|2',
  '叶月|Hazuki|2', '文月|Fumizuki|2', '师走|Shiwasu|2', '九条|Kujo|2', '一条|Ichijo|2',
  '二条|Nijo|2', '三条|Sanjo|2', '四宫|Shinomiya|2', '五条|Gojo|2', '七海|Nanami|2',
  '八神|Yagami|2', '十文字|Jumonji|2', '雾岛|Kirishima|2', '敷岛|Shikishima|2', '久远|Kuon|2',
  '白井|Shirai|2', '雪之下|Yukinoshita|2', '由比滨|Yuigahama|2', '雨宫|Amamiya|2', '风间|Kazama|2',
  '花泽|Hanazawa|2', '折原|Orihara|2', '平和岛|Heiwajima|2', '朽木|Kuchiki|2', '市丸|Ichimaru|2',
  '更木|Zaraki|2', '浮竹|Ukitake|2', '京乐|Kyoraku|2', '浦原|Urahara|2', '四枫院|Shihoin|2',
  '绫小路|Ayanokoji|2', '西园寺|Saionji|2', '东条|Tojo|2', '南条|Nanjo|2', '北原|Kitahara|2',
  '有栖川|Arisugawa|2', '鹭宫|Saginomiya|2', '鹰司|Takatsukasa|2', '近卫|Konoe|2', '橘|Tachibana|2',
  '椿|Tsubaki|2', '枫|Kaede|2', '柊|Hiiragi|2', '榊|Sakaki|2', '梓|Azusa|2',
  '天野|Amano|2', '月岛|Tsukishima|2', '星宫|Hoshimiya|2', '日暮|Higurashi|2', '宵宫|Yoimiya|2',
  '宵待|Yoimachi|2', '神崎|Kanzaki|2', '神乐|Kagura|2', '鬼灯|Hozuki|2', '白银|Shirogane|2',
  '赤井|Akai|2', '灰原|Haibara|2', '工藤|Kudo|2', '冲矢|Okiya|2', '世良|Sera|2',
  '远坂|Tosaka|2', '卫宫|Emiya|2', '间桐|Mato|2', '两仪|Ryougi|2', '黑桐|Kokuto|2',
  '苍崎|Aozaki|2', '浅上|Asagami|2', '濑户|Seto|2', '千岁|Chitose|2', '鸣神|Narukami|2',
  '白河|Shirakawa|2', '黑泽|Kurosawa|2', '夏川|Natsukawa|2', '冬木|Fuyuki|2', '春原|Sunohara|2',
  '秋月|Akizuki|2', '真壁|Makabe|2', '真野|Mano|2', '宇佐美|Usami|2', '小鸟游|Takanashi|2',
  '逢坂|Aisaka|2', '高须|Takasu|2', '川嶋|Kawashima|2', '栉枝|Kushieda|2', '古河|Furukawa|2',
  '藤林|Fujibayashi|2', '坂上|Sakagami|2', '一之濑|Ichinose|2', '新海|Shinkai|2', '庵野|Anno|2',
  '黑崎|Kurosaki|2', '日番谷|Hitsugaya|2', '志波|Shiba|2', '天城|Amagi|2', '须王|Suoh|2',
  '黑崎|Kurosaki|2', '日番谷|Hitsugaya|2', '志波|Shiba|2', '天城|Amagi|2', '须王|Suoh|2',
  '凤|Otori|2', '常陆院|Hitachiin|2', '早乙女|Saotome|2', '响|Hibiki|2', '九鬼|Kuki|2',
  '西条|Saijo|2', '东云|Shinonome|2', '南云|Nagumo|2', '北见|Kitami|2', '朝仓|Asakura|2',
];

const JAPANESE_GIVEN_RAW = [
  // male tier 0
  '莲|Ren|m|0', '翔太|Shota|m|0', '大翔|Hiroto|m|0', '阳翔|Haruto|m|0', '悠斗|Yuto|m|0',
  '飒太|Sota|m|0', '树|Itsuki|m|0', '凑|Minato|m|0', '朝陽|Asahi|m|0', '海斗|Kaito|m|0',
  '拓海|Takumi|m|0', '健太|Kenta|m|0', '裕太|Yuta|m|0', '达也|Tatsuya|m|0', '和也|Kazuya|m|0',
  '直人|Naoto|m|0', '翔|Sho|m|0', '翼|Tsubasa|m|0', '陆|Riku|m|0', '空|Sora|m|0',
  '大辉|Daiki|m|0', '亮|Ryo|m|0', '俊|Shun|m|0', '诚|Makoto|m|0', '健|Ken|m|0',
  '拓也|Takuya|m|0', '智也|Tomoya|m|0', '刚|Tsuyoshi|m|0', '哲也|Tetsuya|m|0', '修|Osamu|m|0',
  '隆|Takashi|m|0', '博|Hiroshi|m|0', '明|Akira|m|0', '学|Manabu|m|0', '正|Tadashi|m|0',
  '武|Takeshi|m|0', '浩|Hiroshi|m|0', '勇|Isamu|m|0', '进|Susumu|m|0', '淳|Jun|m|0',
  // male tier 1
  '律|Ritsu|m|1', '遥|Haruka|m|1', '朔|Saku|m|1', '凪|Nagi|m|1', '瑛|Ei|m|1',
  '怜|Rei|m|1', '苍真|Soma|m|1', '悠真|Yuma|m|1', '阳太|Hinata|m|1', '庆太|Keita|m|1',
  '圭|Kei|m|1', '彰|Akira|m|1', '司|Tsukasa|m|1', '匠|Takumi|m|1', '隼人|Hayato|m|1',
  '恭平|Kyohei|m|1', '凉介|Ryosuke|m|1', '优介|Yusuke|m|1', '慎二|Shinji|m|1', '健二|Kenji|m|1',
  '政宗|Masamune|m|1', '信长|Nobunaga|m|1', '光秀|Mitsuhide|m|1', '一真|Kazuma|m|1', '直树|Naoki|m|1',
  '秀树|Hideki|m|1', '雅树|Masaki|m|1', '康介|Kosuke|m|1', '大辅|Daisuke|m|1', '太一|Taichi|m|1',
  '雄一|Yuichi|m|1', '慎一|Shinichi|m|1', '悠一|Yuichi|m|1', '京介|Kyosuke|m|1', '泰介|Taisuke|m|1',
  '春树|Haruki|m|1', '夏树|Natsuki|m|1', '秋人|Akito|m|1', '冬马|Toma|m|1', '雪斗|Yukito|m|1',
  '新太|Arata|m|1', '伊织|Iori|m|1', '薫|Kaoru|m|1', '雫|Shizuku|m|1', '梓|Azusa|m|1',
  '真琴|Makoto|m|1', '和树|Kazuki|m|1', '隆之|Takayuki|m|1', '博之|Hiroyuki|m|1', '雅人|Masato|m|1',
  // male tier 2
  '弦|Gen|m|2', '夜|Yoru|m|2', '晓|Akatsuki|m|2', '绯|Aka|m|2', '翠|Midori|m|2',
  '刹那|Setsuna|m|2', '零|Rei|m|2', '修司|Shuji|m|2', '景吾|Keigo|m|2', '悠仁|Yuji|m|2',
  '悟|Satoru|m|2', '夏油|Suguru|m|2', '恵|Megumi|m|2', '伏黒|Fushiguro|m|2', '真澄|Masumi|m|2',
  '透|Toru|m|2', '昴|Subaru|m|2', '景光|Hiromitsu|m|2', '研二|Kenji|m|2', '陣平|Jinpei|m|2',
  '静雄|Shizuo|m|2', '临也|Izaya|m|2', '正臣|Masaomi|m|2', '帝人|Mikado|m|2', '清隆|Kiyotaka|m|2',
  '比企谷|Hachiman|m|2', '朋也|Tomoya|m|2', '伦太郎|Rintaro|m|2', '桐人|Kirito|m|2', '尤吉欧|Eugeo|m|2',
  '夜神|Light|m|2', '鲁路修|Lelouch|m|2', '朱雀|Suzaku|m|2', '奏|Kanade|m|2', '晴明|Seimei|m|2',
  '宗像|Reisi|m|2', '周防|Mikoto|m|2', '草薙|Izumo|m|2', '伏见|Saruhiko|m|2', '八田|Misaki|m|2',
  // female tier 0
  '葵|Aoi|f|0', '阳葵|Himari|f|0', '凛|Rin|f|0', '结衣|Yui|f|0', '美咲|Misaki|f|0',
  '樱|Sakura|f|0', '萌|Moe|f|0', '彩|Aya|f|0', '爱|Ai|f|0', '优|Yu|f|0',
  '菜菜子|Nanako|f|0', '美优|Miyu|f|0', '花音|Kanon|f|0', '心春|Koharu|f|0', '阳菜|Hina|f|0',
  '琴音|Kotone|f|0', '真由|Mayu|f|0', '沙耶|Saya|f|0', '绘里|Eri|f|0', '麻衣|Mai|f|0',
  '惠|Megumi|f|0', '香|Kaori|f|0', '瞳|Hitomi|f|0', '遥香|Haruka|f|0', '明日香|Asuka|f|0',
  '由美|Yumi|f|0', '久美子|Kumiko|f|0', '美纪|Miki|f|0', '直美|Naomi|f|0', '真纪|Maki|f|0',
  '早纪|Saki|f|0', '千寻|Chihiro|f|0', '诗织|Shiori|f|0', '菜月|Natsuki|f|0', '美玲|Mirei|f|0',
  '玲奈|Reina|f|0', '佳奈|Kana|f|0', '莉子|Riko|f|0', '桃子|Momoko|f|0', '杏奈|Anna|f|0',
  // female tier 1
  '澪|Mio|f|1', '紬|Tsumugi|f|1', '汐|Shio|f|1', '枫|Kaede|f|1', '椿|Tsubaki|f|1',
  '栞|Shiori|f|1', '梢|Kozue|f|1', '穗乃果|Honoka|f|1', '绫音|Ayane|f|1', '琴美|Kotomi|f|1',
  '夏美|Natsumi|f|1', '春香|Haruka|f|1', '秋穂|Akiho|f|1', '冬花|Fuyuka|f|1', '雪乃|Yukino|f|1',
  '结菜|Yuina|f|1', '瑞希|Mizuki|f|1', '咲良|Sakura|f|1', '雏乃|Hinano|f|1', '柚希|Yuzuki|f|1',
  '茜|Akane|f|1', '蓝|Ai|f|1', '萌香|Moeka|f|1', '莉奈|Rina|f|1', '里奈|Rina|f|1',
  '香织|Kaori|f|1', '知世|Tomoyo|f|1', '七海|Nanami|f|1', '一花|Ichika|f|1', '二乃|Nino|f|1',
  '三玖|Miku|f|1', '四叶|Yotsuba|f|1', '五月|Itsuki|f|1', '真白|Mashiro|f|1', '七海|Nanami|f|1',
  '凉子|Ryoko|f|1', '千秋|Chiaki|f|1', '千早|Chihaya|f|1', '雪音|Yukine|f|1', '时雨|Shigure|f|1',
  '初音|Hatsune|f|1', '铃|Rin|f|1', '巡|Meguru|f|1', '优花|Yuka|f|1', '理沙|Risa|f|1',
  '理香|Rika|f|1', '纱雾|Sagiri|f|1', '日和|Hiyori|f|1', '日菜|Hina|f|1', '花恋|Karen|f|1',
  // female tier 2
  '辉夜|Kaguya|f|2', '桔梗|Kikyo|f|2', '戈薇|Kagome|f|2', '弥勒|Miroku|f|2', '珊瑚|Sango|f|2',
  '夜空|Yozora|f|2', '星奈|Sena|f|2', '宵|Yoi|f|2', '朔夜|Sakuya|f|2', '紫苑|Shion|f|2',
  '萤|Hotaru|f|2', '椿|Tsubaki|f|2', '芙蓉|Fuyo|f|2', '菖蒲|Ayame|f|2', '抚子|Nadeshiko|f|2',
  '彼岸|Higan|f|2', '露琪亚|Rukia|f|2', '织姬|Orihime|f|2', '乱菊|Rangiku|f|2', '碎蜂|Soifon|f|2',
  '奏|Kanade|f|2', '由理|Yuri|f|2', '樱庭|Sakuraba|f|2', '凛音|Rinne|f|2', '月读|Tsukuyomi|f|2',
  '羽川|Tsubasa|f|2', '战场原|Hitagi|f|2', '忍|Shinobu|f|2', '真宵|Mayoi|f|2', '骏河|Suruga|f|2',
  '神原|Suruga|f|2', '月火|Tsukihi|f|2', '火怜|Karen|f|2', '千反田|Eru|f|2', '伊原|Mayaka|f|2',
  '朝比奈|Mikuru|f|2', '长门|Yuki|f|2', '凉宫|Haruhi|f|2', '樱井|Sakurai|f|2', '雪菜|Yukina|f|2',
  // neutral
  '光|Hikari|n|0', '律|Ritsu|n|1', '凪|Nagi|n|1', '朔|Saku|n|1', '葵|Aoi|n|0',
  '空|Sora|n|0', '悠|Yu|n|0', '薰|Kaoru|n|1', '雫|Shizuku|n|1', '怜|Rei|n|1',
  '遥|Haruka|n|0', '千秋|Chiaki|n|1', '梓|Azusa|n|1', '枫|Kaede|n|1', '瑞希|Mizuki|n|1',
  '真琴|Makoto|n|1', '翼|Tsubasa|n|0', '奏|Kanade|n|1', '司|Tsukasa|n|1', '泉|Izumi|n|1',
  '晶|Akira|n|1', '忍|Shinobu|n|2', '萤|Hotaru|n|2', '椿|Tsubaki|n|2', '绫|Aya|n|1',
];

function parseJapaneseList(raw: string[], withGender: boolean): JapaneseNameEntry[] {
  const seen = new Set<string>();
  const out: JapaneseNameEntry[] = [];
  for (const row of raw) {
    const parts = row.split('|');
    const zh = parts[0]?.trim();
    const romaji = parts[1]?.trim();
    if (!zh || !romaji) continue;
    // 剔除误放入的 3 字姓氏形态人名
    if (withGender && ['伏黒', '比企谷', '羽川', '战场原', '千反田', '伊原', '朝比奈', '长门', '凉宫', '樱井', '樱庭', '夏油', '夜神', '宗像', '周防', '草薙', '伏见', '八田', '神原', '弥勒', '桔梗'].includes(zh)) {
      continue;
    }
    if (seen.has(zh)) continue;
    seen.add(zh);
    if (withGender) {
      const g = (parts[2] as CharGender) || 'n';
      const tier = (Number(parts[3]) as 0 | 1 | 2) || 0;
      out.push({ zh, romaji, g, tier });
    } else {
      const tier = (Number(parts[2]) as 0 | 1 | 2) || 0;
      out.push({ zh, romaji, tier });
    }
  }
  return out;
}

const JAPANESE_SURNAMES: JapaneseNameEntry[] = parseJapaneseList(JAPANESE_SURNAMES_RAW, false);
const JAPANESE_GIVEN: JapaneseNameEntry[] = parseJapaneseList(JAPANESE_GIVEN_RAW, true);

// 补充真实日式名，确保 JAPANESE_GIVEN 稳定 > 270
const EXTRA_JP_GIVEN_RAW = [
  '健一|Kenichi|m|0', '浩一|Koichi|m|0', '诚一|Seiichi|m|0', '雄太|Yuta|m|0', '亮太|Ryota|m|0',
  '翔马|Shoma|m|1', '优马|Yuma|m|1', '龙之介|Ryunosuke|m|1', '太朗|Taro|m|0', '次郎|Jiro|m|0',
  '一郎|Ichiro|m|0', '慎太郎|Shintaro|m|1', '健太郎|Kentaro|m|0', '雄大|Yudai|m|0', '晃大|Kodai|m|1',
  '大智|Daichi|m|0', '智弘|Tomohiro|m|1', '正弘|Masahiro|m|1', '义弘|Yoshihiro|m|1', '秀明|Hideaki|m|1',
  '俊明|Toshiaki|m|1', '康平|Kohei|m|1', '俊介|Shunsuke|m|0', '祐介|Yusuke|m|0', '圭介|Keisuke|m|0',
  '悠介|Yusuke|m|0', '健司|Kenji|m|0', '浩司|Koji|m|0', '拓真|Takuma|m|1', '慎吾|Shingo|m|1',
  '省吾|Shogo|m|1', '翔吾|Shogo|m|1', '大悟|Daigo|m|1', '健吾|Kengo|m|1', '直之|Naoyuki|m|1',
  '智之|Tomoyuki|m|1', '克己|Katsumi|m|1', '胜彦|Katsuhiko|m|1', '武彦|Takehiko|m|1', '俊彦|Toshihiko|m|1',
  '美佳|Mika|f|0', '由佳|Yuka|f|0', '千佳|Chika|f|0', '裕子|Yuko|f|0', '阳子|Yoko|f|0',
  '惠子|Keiko|f|0', '智子|Tomoko|f|0', '直子|Naoko|f|0', '晶子|Akiko|f|0', '明美|Akemi|f|0',
  '清美|Kiyomi|f|0', '真美|Mami|f|0', '奈美|Nami|f|0', '菜穗|Naho|f|1', '瑞穗|Mizuho|f|1',
  '美穗|Miho|f|0', '千穗|Chiho|f|1', '纱希|Saki|f|1', '美希|Miki|f|1', '早希|Saki|f|1',
  '优希|Yuki|f|1', '美羽|Miu|f|1', '千羽|Chiha|f|2', '音羽|Otoha|f|2', '结羽|Yuu|f|2',
  '花帆|Kaho|f|1', '美帆|Miho|f|0', '夏帆|Kaho|f|1', '真帆|Maho|f|1', '菜摘|Natsumi|f|1',
  '花菜|Hana|f|0', '佳菜|Kana|f|0', '美奈|Mina|f|0', '里奈子|Rinako|f|1', '真凛|Marin|f|1',
  '铃音|Suzune|f|2', '琴叶|Kotoha|f|2', '彩叶|Iroha|f|2', '舞花|Maika|f|2', '梦花|Yumeka|f|2',
  '雪花|Sekka|f|2', '怜奈|Reina|f|1', '沙希子|Sakiko|f|1', '有希子|Yukiko|f|1', '沙知子|Sachiko|f|0',
  '莉绪|Rio|f|1', '美绪|Mio|f|1', '奈绪|Nao|f|1', '真绪|Mao|f|1', '彩香|Ayaka|f|0',
  '优香|Yuka|f|0', '美香|Mika|f|0', '清香|Sayaka|f|1', '玲花|Reika|f|1', '爱花|Aika|f|1',
  '优里|Yuri|f|1', '沙耶香|Sayaka|f|1', '萌绘|Moe|f|1', '梨花|Rika|f|1', '梨乃|Rino|f|1',
  '桃香|Momoka|f|1', '柚香|Yuzuka|f|1', '杏理|Anri|f|2', '纱理奈|Sarina|f|2', '麻理子|Mariko|f|1',
  '亜美|Ami|f|0', '絵美|Emi|f|0', '恵美|Emi|f|0', '仁美|Hitomi|f|0', '成美|Narumi|f|1',
  '春菜|Haruna|f|0', '夏菜|Natsuna|f|1', '秋菜|Akina|f|1', '冬菜|Fuyuna|f|2', '萌菜|Moena|f|1',
  '莉央|Rio|f|1', '心央|Mio|f|1', '真央|Mao|f|1', '朱音|Akane|f|1', '初花|Hatsuka|f|2',
  '一树|Kazuki|m|1', '夏彦|Natsuhiko|m|2', '秋彦|Akihiko|m|1', '春彦|Haruhiko|m|1', '朝比|Asahi|m|2',
  '悠斗|Yuto|m|0', '凛太|Rinta|m|2', '朔太郎|Sakutaro|m|2', '景太郎|Keitaro|m|2', '新之助|Shinnosuke|m|1',
  '健之助|Kennosuke|m|1', '幸太郎|Kotaro|m|1', '昂|Subaru|m|2', '慧|Kei|m|2', '柊平|Shuhei|m|2',
  '桐太|Kirita|m|2', '怜央|Leo|m|1', '苍太|Sota|m|0', '悠翔|Yuto|m|1', '结翔|Yuito|m|1',
  '律希|Ritsuki|m|2', '苍大|Sodai|m|1', '瑛太|Eita|m|1', '理人|Rihito|m|2', '碧|Ao|n|1',
  '湊斗|Minato|m|1', '陽平|Yohei|m|1', '祐太|Yuta|m|0', '直也|Naoya|m|0', '浩平|Kohei|m|0',
  '克也|Katsuya|m|1', '昌平|Shohei|m|1', '竜也|Tatsuya|m|1', '貴大|Takahiro|m|1', '貴志|Takashi|m|0',
  '光一|Koichi|m|0', '昭宏|Akihiro|m|1', '雅彦|Masahiko|m|1', '典弘|Norihiro|m|1', '恒一|Koichi|m|1',
  '敬太|Keita|m|0', '栄治|Eiji|m|1', '慎吾|Shingo|m|1', '泰三|Taizo|m|2', '源三|Genzo|m|2',
];
const seenJpGiven = new Set(JAPANESE_GIVEN.map((g) => g.zh));
for (const entry of parseJapaneseList(EXTRA_JP_GIVEN_RAW, true)) {
  if (!seenJpGiven.has(entry.zh)) {
    seenJpGiven.add(entry.zh);
    JAPANESE_GIVEN.push(entry);
  }
}

// ============================================================================
// 8. 赛博 / 科幻 / 末世废土（冷硬短名 + 修饰×核心 代号矩阵）
// ============================================================================

const MODERN_ELDER_GIVEN_M = [
  '建国', '德华', '志强', '文斌', '国强', '永康', '明辉', '顺成', '安邦', '世昌',
  '建军', '卫东', '国华', '家明', '和平', '安康', '振华', '永强', '长顺', '福生',
  '有为', '庆丰', '德昌', '荣华', '忠良', '仁义', '志明', '国栋', '文涛', '明德',
  '永生', '建华', '广田', '承业', '绍华', '守诚', '清河', '正阳', '景春', '仲平',
];

const MODERN_ELDER_GIVEN_F = [
  '桂兰', '秀英', '玉梅', '淑芬', '春华', '秋香', '美华', '丽娟', '秀珍', '玉琴',
  '桂芳', '翠莲', '凤英', '红梅', '桂枝', '丽华', '海燕', '淑贞', '秀兰', '玉珍',
  '芳华', '彩云', '敏华', '慧珍', '雅琴', '静娴', '素华', '春梅', '秋芳', '冬梅',
  '翠华', '桂英', '玉华', '淑华', '丽萍', '晓梅', '美珍', '金兰', '瑞芬', '文英',
];

const WUXIA_CURATED_GIVEN_M = [
  '怀瑾', '明远', '清越', '长宁', '景行', '望舒', '含章', '嘉禾', '青岚', '折桂',
  '照雪', '知微', '听澜', '松风', '晏清', '舒卷', '停云', '归舟', '疏朗', '玄度',
  '伯言', '景初', '长风', '清晏', '修远', '承泽', '湛明', '朗月', '崇礼', '致远',
  '守谦', '谨言', '明诚', '怀远', '逸群', '鸿远', '书恒', '青崖', '云帆', '鹤归',
];

const WUXIA_CURATED_GIVEN_F = [
  '知微', '照雪', '清越', '长宁', '青岚', '折桂', '望舒', '含章', '嘉禾', '疏影',
  '听雪', '栖迟', '采薇', '芷兰', '蘅芜', '婉清', '令仪', '昭华', '素心', '凝霜',
  '琼华', '瑾瑜', '霏微', '漪澜', '佩兰', '明镜', '扶光', '栖桐', '晚晴', '语溪',
  '初霁', '静姝', '兰芝', '茗烟', '芸香', '绛雪', '清歌', '轻云', '枕霜', '知秋',
];

const CYBER_SURNAMES = [
  '陆', '沈', '林', '周', '陈', '顾', '江', '谢', '柯', '宋', '许', '唐', '韩', '叶', '程', '魏',
  '苏', '丁', '任', '卢', '钟', '姜', '崔', '谭', '范', '石', '金', '方', '邹', '白', '孟', '秦',
  '侯', '尹', '薛', '段', '雷', '严', '莫', '孔', '韦', '贺', '陶', '冷', '封', '卓', '温', '裴',
  '季', '霍', '齐', '穆', '聂', '邢', '辛', '倪', '祁', '左', '关', '凌', '谈', '迟', '蓝', '闵',
];

const CYBER_GIVEN_M = [
  '野', '沉', '锐', '锋', '断', '渡', '朔', '凛', '澈', '铁', '灰', '锈', '寂', '冷', '孤', '玄',
  '钧', '铎', '铭', '钢', '刃', '弦', '弓', '矢', '岚', '潮', '渊', '泽', '零', '九', '七', '三',
  '北', '西', '东', '南', '衡', '枢', '锚', '轨', '锁', '链', '桩', '塔', '核', '波', '频', '码',
  '噪', '影', '痕', '迹', '残', '烬', '燃', '炽', '蚀', '裂', '碎', '折', '截', '斩', '默', '停',
];

const CYBER_GIVEN_F = [
  '霓', '汐', '零', '微', '霜', '雾', '影', '夜', '灯', '弦', '铃', '音', '频', '码', '蓝', '绯',
  '银', '灰', '白', '素', '冷', '清', '静', '澄', '离', '浅', '初', '末', '尘', '砂', '星', '月',
  '昼', '宵', '暮', '晓', '澜', '漪', '霏', '露', '雪', '冰', '棱', '镜', '晶', '璃', '琥', '珀',
  '羽', '翼', '翎', '雀', '鸦', '蝶', '蝉', '萤', '锚', '钥', '锁', '印', '契', '诺', '忆', '眠',
];

const CYBER_MODIFIERS = [
  '灰', '铁', '白', '黑', '赤', '银', '锈', '断', '折', '碎', '零', '冷', '暗', '盲', '哑', '独',
  '孤', '残', '旧', '废', '空', '静', '死', '沉', '夜', '霜', '雾', '雨', '霓', '电', '磁', '波',
  '频', '噪', '帧', '核', '钢', '铜', '铅', '锡', '汞', '碳', '硅', '钛', '铬', '钴', '氮', '氩',
  '逆', '反', '伪', '虚', '半', '末', '初', '旧', '重', '轻', '低', '高', '短', '长', '深', '浅',
  '无声', '白噪', '断线', '失频', '冷启', '过载', '离线', '休眠', '零号', '逆流', '暗网', '沉箱',
  '废铁', '焦痕', '锈斑', '碎镜', '低轨', '高压', '残波', '失焦', '脱轨', '潜航',
];

const CYBER_CORES = [
  '鸦', '雀', '鹰', '隼', '鸮', '狐', '狼', '豹', '蛇', '蝎', '蜂', '蚁', '蛾', '蝶', '鲸', '鲨',
  '犬', '猫', '兔', '鹿', '猿', '鼠', '虫', '鱼', '翼', '羽', '爪', '齿', '瞳', '核', '芯', '线',
  '锚', '锁', '钥', '门', '窗', '塔', '桩', '桥', '轨', '轮', '钟', '铃', '灯', '镜', '针', '钉',
  '刃', '锤', '钳', '锯', '阀', '管', '槽', '盘', '箱', '罐', '壳', '甲', '盾', '帆', '舟', '艇',
  '噪', '波', '频', '码', '键', '位', '字节', '脉冲', '回声', '信标', '航标', '残骸', '幽灵', '行者',
  '信使', '扳手', '猎手', '拾荒', '清道', '夜哨', '守门', '摆渡', '折翼', '断弦', '铁骨', '灰烬',
];

const CYBER_SERIAL_PREFIXES = 'K V X Z N R M S T C D G H J L P Q A B E'.split(' ');

// ============================================================================
// 9. 民俗 / 江湖外号 / 志怪（folk）
// ============================================================================

const FOLK_GIVEN_M = [
  '老栓', '大柱', '铁生', '二狗', '三儿', '四喜', '五福', '六顺', '七郎', '八斤', '九斤', '石头',
  '栓子', '柱子', '墩子', '铁蛋', '木头', '虎子', '顺子', '满仓', '长生', '福生', '禄生', '寿生',
  '根生', '水生', '土生', '金生', '火生', '来福', '旺财', '有才', '守信', '守义', '仁义', '忠厚',
  '德福', '永福', '长贵', '大贵', '庆山', '山河', '河山', '大江', '铁柱', '铜锁', '银锁', '金锁',
  '栓柱', '大壮', '二牛', '三虎', '四海', '五岳', '六合', '七星', '八方', '九泉', '十里', '百川',
];

const FOLK_GIVEN_F = [
  '桂花', '翠花', '莲花', '菊花', '兰花', '梅花', '荷花', '桃花', '杏花', '梨花', '枣花', '麦穗',
  '谷雨', '秋实', '春桃', '夏荷', '秋菊', '冬梅', '秀兰', '秀英', '秀芬', '秀珍', '桂芝', '桂芬',
  '翠兰', '翠莲', '翠萍', '玉兰', '玉珍', '玉凤', '玉梅', '银杏', '金凤', '彩霞', '红霞', '云霞',
  '满枝', '春枝', '杏枝', '梅枝', '细妹', '满妹', '幺妹', '招娣', '来娣', '盼弟', '念儿', '喜儿',
];

const FOLK_NICKNAMES = [
  '老栓', '七爷', '白面', '三姑', '无常', '鬼见愁', '笑面虎', '青衣鬼', '铁算盘', '冷面阎王',
  '阴山客', '守村人', '赶尸匠', '扎纸匠', '抬棺人', '捞尸人', '打更人', '摸金校尉', '算命瞎子',
  '赤脚大仙', '独眼龙', '疤面', '缺指', '瘸腿', '哑巴', '驼背', '麻子', '秃鹰', '老烟枪',
  '酒坛子', '药罐子', '闷葫芦', '泥鳅', '黄鼠狼', '穿山甲', '地头蛇', '过江龙', '座山雕',
  '一剪梅', '半仙儿', '活神仙', '铁公鸡', '笑面佛', '夜叉', '判官', '黑白无常', '阴差', '报丧鸟',
  '夜猫子', '乌鸦嘴', '老狐狸', '旱獭', '水猴子', '山魈', '白狐', '黑猫', '花蛇', '青皮',
  '红姑娘', '花大姐', '二奶奶', '三太爷', '四老爷', '五姑娘', '六爷', '八爷', '九叔', '十娘',
  '老窑工', '老船夫', '老渡工', '老猎户', '老药农', '老更夫', '老掌柜', '老账房', '老仵作', '老道士',
];

const FOLK_OCCUPATION_PREFIXES = [
  '纸扎', '断指', '打更', '捞尸', '抬棺', '算卦', '摸骨', '剃头', '补锅', '钉鞋', '卖炭', '摇船',
  '摆渡', '打铁', '酿酒', '杀猪', '贩茶', '唱戏', '吹笙', '敲锣', '写碑', '刻章', '绣花', '染布',
  '看井', '守坟', '点灯', '熬药', '捉鬼', '画符', '阴山', '鬼市', '黑店', '破庙', '独眼', '白发',
  '哑巴', '瘸腿', '笑面', '冷面', '铁面', '红衣', '青衣', '黑袍', '灰衫', '蓑衣', '斗笠', '草鞋',
];

const FOLK_EPITHET_SUFFIXES = [
  '客', '爷', '叔', '伯', '婆', '姑', '娘', '仙', '翁', '郎', '鬼', '匠', '手', '眼', '嘴', '刀',
  '鞭', '灯', '钟', '鼓', '伞', '船', '鸦', '狐', '蛇', '虎', '狼', '鹰', '龟', '鼠',
];

// ============================================================================
// 10. 不雅 / 尴尬谐音黑名单
// ============================================================================

const BLACKLIST_EXACT_PINYIN: ReadonlySet<string> = new Set([
  'shizhenxiang', 'duziteng', 'fanjin', 'yangwei', 'baita', 'baitu', 'wangba', 'hundan',
  'shabi', 'shagua', 'goushi', 'laji', 'niubi', 'siren', 'siqian', 'siwang', 'bichao',
  'shihou', 'shitou', 'shiyou', 'shitian', 'wuli', 'kexing', 'caonima', 'gouniangyang',
  'zhangwei', 'maying', 'liuhua', 'zhaosi', 'wangsi', 'qusi', 'qisi', 'nisi', 'wosi',
  'shijian', 'shitai', 'shiguan', 'shishen', 'shihuai', 'shihai', 'daitao', 'caodan',
  'gundan', 'chudan', 'shoudan', 'gouzi', 'zhuzi', 'zhutou', 'goutou', 'gouliang',
  'zhuliang', 'jibai', 'jiba', 'baimao', 'heitao', 'diaosi', 'shenjing', 'fuzhi',
  'huazhi', 'shabi', 'erdiao', 'shier', 'wubai', 'erbaiwu', 'sanba', 'hanhan',
  'caotai', 'shidiao', 'shicao', 'shigou', 'shizhu', 'shifang', 'shibing', 'shifu',
  'fanbing', 'fandiao', 'faner', 'guitai', 'guiqi', 'sigui', 'siya', 'siyan', 'sige',
  'yisi', 'wusi', 'ershi', 'shiba', 'sijiao', 'duanming', 'duanzi', 'yaoguai',
]);

const BLACKLIST_SUBSTRINGS: readonly string[] = [
  'shizhenxiang', 'duziteng', 'duzi', 'yangwei', 'baita', 'fanjin', 'siwang', 'shabi',
  'shagua', 'goushi', 'shihou', 'shitou', 'siren', 'siqian', 'bichao', 'laji', 'baitu',
  'wangba', 'hundan', 'niubi', 'shiyou', 'shitian', 'kexing', 'caonima', 'caodan',
  'gundan', 'jiba', 'diaosi', 'erbaiwu', 'shicao', 'shigou', 'shizhu', 'sigui',
  'shenjing', 'goutou', 'zhutou', 'niao', 'shishen', 'feiwu', 'chuncai',
  'bendan', 'jianren', 'zanghua', 'gouza', 'nainai', 'sb', 'fuck', 'shit', 'bitch',
  'dick', 'cock', 'cunt', 'shabi', 'gouniang', 'zhunaodai', 'shikeng', 'shipen',
];

// 严格单字拼音黑名单（避免与某些姓组合极易出戏）
const BLACKLIST_BAD_COMBOS: readonly RegExp[] = [
  /^shi(zhen|xiang|tiao|guan|gou|zhu|hou|tou|you|tian|dan|nang|keng|pen|ba|cao)/,
  /^du(zi|pi|teng|liu)/,
  /^cao[a-z]+/,
  /^gou(shi|dan|tou|zi|pi)/,
  /^zhu(tou|pi|shi|dan|nao)/,
  /^si(wang|ren|qian|gui|ya|ge|ba|bi)/,
  /^sha(bi|gua|dan|zi|mao)/,
  /^la(ji|shi|sa)/,
  /^wangba/,
  /^hundan/,
  /^yangwei/,
  /^bichao/,
  /^fanjin/,
  /^baita/,
  /^baitu/,
  /^niubi/,
  /^wuli/,
  /^kexing/,
  /^gun[a-z]*/,
];

// 历史名人、经典演义与当代公众熟知全名避雷表（防止出戏撞名）
const FAMOUS_FULL_NAME_BLACKLIST: ReadonlySet<string> = new Set([
  // 帝王将相与历史名臣
  '刘邦', '项羽', '嬴政', '秦始皇', '刘彻', '李世民', '武则天', '赵匡胤', '朱元璋', '朱棣',
  '康熙', '乾隆', '雍正', '曹操', '刘备', '孙权', '关羽', '张飞', '赵云', '马超',
  '黄忠', '诸葛亮', '周瑜', '司马懿', '吕布', '貂蝉', '庞统', '陆逊', '鲁肃', '黄盖',
  '夏侯惇', '夏侯渊', '张辽', '典韦', '许褚', '郭嘉', '贾诩', '荀彧', '姜维', '魏延',
  '韩信', '张良', '萧何', '陈平', '周勃', '卫青', '霍去病', '李广', '苏武', '张骞',
  '岳飞', '文天祥', '辛弃疾', '寇准', '包拯', '海瑞', '张居正', '戚继光', '郑和', '郑成功',
  '林则徐', '曾国藩', '李鸿章', '左宗棠', '孙中山', '商鞅', '吕不韦', '廉颇', '蔺相如', '白起',
  '王翦', '李斯', '蒙恬', '管仲', '晏婴', '范蠡', '西施', '王昭君', '杨玉环', '杨贵妃',
  '花木兰', '樊梨花', '穆桂英', '卫子夫', '吕雉', '蔡文姬', '班昭', '上官婉儿', '李师师',
  // 文豪诗人、思想家与科学家
  '孔子', '孟子', '老子', '庄子', '墨子', '韩非', '屈原', '司马迁', '班固', '陶渊明',
  '李白', '杜甫', '白居易', '王维', '孟浩然', '李商隐', '杜牧', '刘禹锡', '韩愈', '柳宗元',
  '苏轼', '苏东坡', '苏洵', '苏辙', '欧阳修', '王安石', '曾巩', '陆游', '李清照', '范仲淹',
  '柳永', '姜夔', '秦观', '晏殊', '黄庭坚', '元稹', '贺知章', '王勃', '王昌龄', '高适',
  '岑参', '曹植', '曹丕', '王羲之', '颜真卿', '柳公权', '吴道子', '顾恺之', '唐伯虎', '唐寅',
  '郑板桥', '曹雪芹', '施耐庵', '罗贯中', '吴承恩', '蒲松龄', '祖冲之', '张衡', '华佗', '扁鹊',
  '孙思邈', '李时珍', '沈括', '宋应星', '徐霞客',
  // 经典文学与演义人物
  '林黛玉', '贾宝玉', '薛宝钗', '王熙凤', '史湘云', '妙玉', '秦可卿', '贾母', '晴雯', '袭人',
  '孙悟空', '唐僧', '唐三藏', '猪八戒', '沙悟净', '沙僧', '白骨精', '牛魔王', '二郎神', '哪吒',
  '宋江', '林冲', '武松', '鲁智深', '李逵', '吴用', '花荣', '卢俊义', '潘金莲', '西门庆',
  '许仙', '白素贞', '法海', '梁山伯', '祝英台', '牛郎', '织女', '焦仲卿', '刘兰芝',
  // 现当代文坛名家
  '鲁迅', '周树人', '老舍', '巴金', '茅盾', '郭沫若', '朱自清', '徐志摩', '林徽因', '梁思成',
  '钱钟书', '杨绛', '沈从文', '张爱玲', '冰心', '丁玲', '郁达夫', '闻一多', '胡适', '蔡元培',
  '陈独秀', '李大钊', '金庸', '古龙', '梁羽生', '琼瑶', '三毛',
  // 当代高频公众熟知人物
  '蔡明', '赵本山', '宋丹丹', '范伟', '郭德纲', '于谦', '小沈阳', '贾玲', '沈腾', '马丽',
  '周杰伦', '林俊杰', '陈奕迅', '王力宏', '陶喆', '五月天', '蔡依林', '张惠妹', '王菲', '邓丽君',
  '刘德华', '张学友', '郭富城', '黎明', '张国荣', '梅艳芳', '周润发', '梁朝伟', '周星驰', '成龙',
  '李连杰', '甄子丹', '吴京', '葛优', '陈道明', '张国立', '唐国强', '章子怡', '巩俐', '张曼玉',
  '范冰冰', '杨幂', '赵丽颖', '胡歌', '肖战', '王一博', '易烊千玺', '马云', '马化腾', '雷军',
  '任正非', '刘强东', '董明珠', '姚明', '刘翔', '李娜', '孙杨', '林丹', '莫言', '余华',
  '刘慈欣', '王小波', '白岩松', '董卿', '何炅', '谢娜', '汪涵', '撒贝宁',
]);


  return {
    SURNAMES,
    SURNAME_MAP,
    FOLK_SURNAME_SET,
    REPUBLIC_SURNAME_SET,
    MODERN_ELEGANT_SURNAME_SET,
    CHINESE_CHAR_POOL,
    CURATED_CHAR_SLOTS,
    CHAR_PINYIN_MAP,
    WUXIA_COURTESY_NAMES,
    REPUBLIC_ALIASES,
    PSEUDO_EAST_CURATED,
    PSEUDO_EAST_PREFIX_M,
    PSEUDO_EAST_PREFIX_F,
    PSEUDO_EAST_SUFFIX_M,
    PSEUDO_EAST_SUFFIX_F,
    PSEUDO_EAST_SURNAMES,
    PSEUDO_EAST_ALIASES,
    WESTERN_SURNAMES,
    WESTERN_GIVEN,
    CTHULHU_SURNAMES,
    CTHULHU_GIVEN,
    CTHULHU_TITLES,
    JAPANESE_SURNAMES,
    JAPANESE_GIVEN,
    MODERN_ELDER_GIVEN_M,
    MODERN_ELDER_GIVEN_F,
    WUXIA_CURATED_GIVEN_M,
    WUXIA_CURATED_GIVEN_F,
    CYBER_SURNAMES,
    CYBER_GIVEN_M,
    CYBER_GIVEN_F,
    CYBER_MODIFIERS,
    CYBER_CORES,
    CYBER_SERIAL_PREFIXES,
    FOLK_GIVEN_M,
    FOLK_GIVEN_F,
    FOLK_NICKNAMES,
    FOLK_OCCUPATION_PREFIXES,
    FOLK_EPITHET_SUFFIXES,
    BLACKLIST_EXACT_PINYIN,
    BLACKLIST_SUBSTRINGS,
    BLACKLIST_BAD_COMBOS,
    FAMOUS_FULL_NAME_BLACKLIST,
  };
}
