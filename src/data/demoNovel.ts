import type { EvaluationMap, NovelData } from '../types/novel';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

export const DEMO_BASE_NOVEL: NovelData = {
  schemaVersion: 1,
  meta: {
    id: 'novel-tidal-clockmaker',
    title: '潮汐钟表匠',
    subtitle: '雾港时差纪事',
    author: '个人创作',
    genre: '蒸汽悬疑 / 长篇连载',
    logline: '在一座靠巨型海潮钟控制时间流速的孤岛港城，年轻修表师林深发现主钟每逢满潮便会偷走下城区的一小时寿命。',
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-20T14:30:00.000Z',
  },
  axisLabels: {
    columnLabel: '卷 / 篇章',
    rowLabel: '线索 / 视角',
  },
  acts: [
    {
      id: 'act-1',
      name: '第一卷 · 潮雾起',
      timeframe: '霜月初',
      order: 0,
      description: '雾港主钟罕见停摆三秒，下城区出现“失时症”死者，林深卷入调查。',
    },
    {
      id: 'act-2',
      name: '第二卷 · 钟楼暗流',
      timeframe: '霜月中',
      order: 1,
      description: '深入上城钟楼议会与旧港档案室，双面青铜怀表的秘密浮出水面。',
    },
    {
      id: 'act-3',
      name: '第三卷 · 大满潮',
      timeframe: '满潮前夕',
      order: 2,
      description: '大满潮临近，真相揭晓，主角团面临决定雾港命运的抉择。',
    },
    {
      id: 'act-4',
      name: '第四卷 · 潮落篇',
      timeframe: '潮落之后',
      order: 3,
      description: '不同剧情走向的分水岭：破晓调频、时间闭环或彻底毁钟。',
    },
  ],
  tracks: [
    {
      id: 'track-main',
      name: '主线 · 潮汐谜案',
      color: '#2B4C7E',
      order: 0,
      description: '围绕海潮主钟停摆与“失时症”真相的核心悬疑线。',
    },
    {
      id: 'track-secret',
      name: '暗线 · 怀表秘辛',
      color: '#C04A3A',
      order: 1,
      description: '五十年前“大退潮”失踪案与双面怀表的隐藏因果。',
    },
    {
      id: 'track-bond',
      name: '人物 · 羁绊与裂痕',
      color: '#4E7A65',
      order: 2,
      description: '林深、沈砚与顾怀章之间信任、背叛与立场冲突。',
    },
  ],
  characters: [
    {
      id: 'char-linshen',
      name: '林深',
      alias: '下城修表匠',
      role: '主角',
      color: '#2B4C7E',
      archetype: '敏锐的局外探寻者',
      age: '26岁',
      faction: '雾港下城修表铺',
      summary: '天生对时间流速异常敏感，能听出齿轮万分之一秒的误差。',
      motivation: '查清养父钟老失踪与下城区居民莫名衰老的真相。',
      flaw: '过度迷信精密秩序，害怕情感失控，习惯独自背负代价。',
      arc: '从只想修好零件的旁观者，成长为敢于直面不公法则的破局者。',
      fateInBranch: '核心调查中，尚未做出终局抉择。',
      notes: '随身携带钟老遗留的半枚双面青铜怀表。',
      tags: ['主角', '听时者', '下城区'],
      position: { x: 110, y: 120 },
    },
    {
      id: 'char-shenyan',
      name: '沈砚',
      alias: '档案书记官',
      role: '双主角',
      color: '#4E7A65',
      archetype: '体制内的清醒叛逆者',
      age: '28岁',
      faction: '钟楼议会旧档局',
      summary: '表面严谨冷淡的上城女书记官，暗中记录了十年间被抹去的时间账本。',
      motivation: '替被议会掩盖的兄长昭雪，让雾港不再靠掠夺下城维生。',
      flaw: '对上城仍有归属纠结，行事审慎有时错失良机。',
      arc: '学会将理性与勇气结合，在公开听证会上站到前台。',
      fateInBranch: '与林深结成脆弱同盟，掌握关键账本。',
      notes: '擅长破译古代潮汐记谱法。',
      tags: ['双主角', '上城区', '知情者'],
      position: { x: 370, y: 90 },
    },
    {
      id: 'char-gu',
      name: '顾怀章',
      alias: '首席大守钟人',
      role: '对立面',
      color: '#9E3A2F',
      archetype: '冷酷的实用主义守护者',
      age: '54岁',
      faction: '钟楼议会',
      summary: '掌控海潮主钟三十年的权威，坚信牺牲下城时间是防止孤岛沉没的唯一办法。',
      motivation: '维持雾港不坠入深海时差裂隙，即使背负千古骂名。',
      flaw: '将活生生的人视作维持机器运转的耗材，拒绝相信存在更温柔的解法。',
      arc: '铁血信念在林深拿出新平衡方案后出现裂纹。',
      fateInBranch: '紧锣密鼓筹备大满潮仪轨，暗中监视林深。',
      notes: '与五十年前的失踪匠人有隐秘渊源。',
      tags: ['反派', '议会首脑', '灰色立场'],
      position: { x: 380, y: 310 },
    },
    {
      id: 'char-baixi',
      name: '白汐',
      alias: '潮汐走私客',
      role: '配角',
      color: '#B57B2C',
      archetype: '游走灰区的消息掮客',
      age: '24岁',
      faction: '旧港黑市',
      summary: '驾驶小蒸汽艇在潮雾禁区来去自如，贩卖“静止沙漏”的机敏少女。',
      motivation: '攒够离开雾港的船票，摆脱注定衰老的宿命。',
      flaw: '嘴上只认利益，关键时刻却总忍不住替朋友兜底。',
      arc: '从逃离者变成帮助下城民众转移的关键舵手。',
      fateInBranch: '在黑市向林深提供偷渡上城的暗道。',
      notes: '熟悉钟楼水下排水道。',
      tags: ['情报', '黑市', '下城区'],
      position: { x: 60, y: 330 },
    },
    {
      id: 'char-zhonglao',
      name: '钟老',
      alias: '失踪的旧匠师',
      role: '配角',
      color: '#735D78',
      archetype: '留下谜题的导师',
      age: '失踪时约60岁',
      faction: '初代主钟建造者',
      summary: '林深的养父，也是当年设计主钟安全阀的唯一幸存工匠。',
      motivation: '留下能无损停钟的“逆摆图纸”，等待足够冷静的后继者。',
      flaw: '为了保护林深隐瞒了太多身世真相。',
      arc: '以回忆与遗物的形式贯穿全书，在第三卷揭示真正身份。',
      fateInBranch: '三年前雨夜失踪，生死未卜。',
      notes: '怀表夹层藏有静音钟室的进入密码。',
      tags: ['导师', '伏笔核心'],
      position: { x: 225, y: 440 },
    },
  ],
  relations: [
    {
      id: 'rel-1',
      sourceId: 'char-linshen',
      targetId: 'char-shenyan',
      label: '秘密同盟',
      color: '#436E5A',
      description: '从互相戒备到共享禁忌档案，成为彼此唯一信任的搭档。',
    },
    {
      id: 'rel-2',
      sourceId: 'char-linshen',
      targetId: 'char-gu',
      label: '理念对立',
      color: '#B84333',
      description: '一个要救人，一个要保城，在钟楼顶层展开终极博弈。',
    },
    {
      id: 'rel-3',
      sourceId: 'char-shenyan',
      targetId: 'char-gu',
      label: '上下级 / 猜忌',
      color: '#A87124',
      dashed: true,
      description: '顾怀章一手提拔沈砚，却不知她暗中收集自己的罪证。',
    },
    {
      id: 'rel-4',
      sourceId: 'char-linshen',
      targetId: 'char-baixi',
      label: '发小 / 线人',
      color: '#436E5A',
      description: '同在下城长大，白汐常给林深带来黑市异动情报。',
    },
    {
      id: 'rel-5',
      sourceId: 'char-zhonglao',
      targetId: 'char-linshen',
      label: '养父与学徒',
      color: '#2B4C7E',
      description: '传授听时技艺，并把最危险的怀表托付给林深。',
    },
    {
      id: 'rel-6',
      sourceId: 'char-zhonglao',
      targetId: 'char-gu',
      label: '昔日同僚',
      color: '#735D78',
      dashed: true,
      description: '五十年前共同校准主钟，后因是否启用“抽时阀”彻底决裂。',
    },
  ],
  worldEntries: [
    {
      id: 'world-rule-tide',
      title: '潮汐时差律',
      category: '世界规则',
      summary: '雾港孤岛受深海磁潮影响，若无主钟稳频，全岛会坠入混乱的时间乱流。',
      details:
        '海潮主钟每秒摆动都会向全岛发射稳定的时间锚点。上城区位于钟塔核心圈，时间流速恒定；下城区位于潮汐边缘，每逢满潮会被议会暗中开启“抽时阀”，将多出的不稳定时间债转嫁给下城居民。',
      attributes: [
        { key: '核心代价', value: '下城居民每次大潮额外老去 1–3 天' },
        { key: '异常表征', value: '铜器生锈加快、钟表倒走、耳鸣听见海浪声' },
      ],
      tags: ['核心法则', '世界观基石'],
    },
    {
      id: 'world-council',
      title: '钟楼议会',
      category: '势力',
      summary: '统治雾港上城区的七人技术官僚机构，垄断所有精密校时权。',
      details:
        '对外宣称“潮汐损耗不可避免”，通过发放校时券控制粮食与医疗配给。内部其实分为强硬维稳派（顾怀章）与秘密改良派。',
      attributes: [
        { key: '所在地', value: '雾港穹顶钟塔' },
        { key: '徽记', value: '双蛇缠绕的黄金擒纵轮' },
      ],
      tags: ['上城区', '权力机构'],
    },
    {
      id: 'world-watch',
      title: '双面青铜怀表',
      category: '物品线索',
      summary: '钟老遗留的神秘怀表，一面走正时，另一面竟在倒数下一次大退潮。',
      details:
        '表壳内刻着微缩的“静音钟室”结构图。当怀表靠近主钟核心十米内，两面指针重合时会打开隐藏三十年的安全减压阀。',
      attributes: [
        { key: '当前持有者', value: '林深' },
        { key: '关键能力', value: '抵消局部时差畸变 180 秒' },
      ],
      tags: ['关键道具', '伏笔'],
    },
    {
      id: 'world-lowtown',
      title: '雾港下城区',
      category: '地点',
      summary: '建在潮汐防波堤阴影下的多层木石街区，常年弥漫盐雾与机油味。',
      details:
        '聚集着修表匠、造船工与渔民。因为长期承受时间抽离，街道上到处都是停走的旧挂钟，居民平均寿命比上城短十五年。',
      attributes: [
        { key: '气候特征', value: '每日两次浓盐雾' },
        { key: '代表地标', value: '锈锚广场、钟老修表铺' },
      ],
      tags: ['场景', '阶层对照'],
    },
    {
      id: 'world-silence-room',
      title: '静音钟室',
      category: '地点',
      summary: '藏在主钟摆锤正下方的真空密室，是全岛唯一不受时间流速影响的死角。',
      details:
        '只有掌握双面怀表与初代声纹的人才能开启。里面封存着五十年前大退潮当夜的真实航行日志与初代守钟人的遗骸。',
      attributes: [
        { key: '风险等级', value: '极高（进入后外界时间停滞感知错乱）' },
      ],
      tags: ['密室', '高潮舞台'],
    },
  ],
  plotCards: [
    {
      id: 'plot-1',
      title: '主钟停摆三秒',
      summary: '霜月朔夜满潮时，从未出错的海潮主钟罕见停摆三秒，全城挂钟倒跳，一名下城老人瞬间白发离世。',
      beats: ['林深在修表铺听见异常低频震动', '锈锚广场爆发恐慌，白汐拉林深去案发现场', '死者手中紧握一枚议会内部铜牌'],
      notes: '开篇建立强悬疑钩子与感官意象：听觉（齿轮错拍）+ 视觉（瞬间衰老）。',
      actId: 'act-1',
      trackId: 'track-main',
      order: 0,
      timeLabel: '朔夜 · 锈锚广场',
      status: 'locked',
      tension: 7,
      characterIds: ['char-linshen', 'char-baixi'],
      worldIds: ['world-rule-tide', 'world-lowtown'],
      tags: ['开篇钩子', '异常事件'],
      stateChanges: [
        { id: 'sc-1', characterId: 'char-linshen', category: '持有物', detail: '从下城老人手中获得议会内部铜牌' },
        { id: 'sc-2', characterId: 'char-linshen', category: '已知秘密', detail: '察觉海潮主钟并非自然走时，听见异常低频错拍' },
      ],
      position: { x: 80, y: 120 },
    },
    {
      id: 'plot-2',
      title: '怀表夹层的微缩图纸',
      summary: '林深拆解养父遗留的[[双面青铜怀表]]，发现内壁蚀刻着主钟地下密室的声学密码。',
      beats: ['怀表在主钟停摆瞬间开始倒转', '显微镜下发现钟老的加密笔迹', '密码指向不存在于公开蓝图中的“[[静音钟室]]”'],
      notes: '埋下核心伏笔，为第三卷潜入静音钟室铺路。',
      actId: 'act-1',
      trackId: 'track-secret',
      order: 0,
      timeLabel: '雨晨 · 修表铺',
      status: 'locked',
      tension: 5,
      characterIds: ['char-linshen', 'char-zhonglao'],
      worldIds: ['world-watch', 'world-silence-room'],
      tags: ['伏笔', '关键道具'],
      stateChanges: [
        { id: 'sc-3', characterId: 'char-linshen', category: '持有物', detail: '解开双面青铜怀表夹层，获得静音钟室声学密码' },
      ],
      position: { x: 80, y: 360 },
    },
    {
      id: 'plot-3',
      title: '旧档局的雨夜交易',
      summary: '林深借[[白汐]]的走私通道潜入上城旧档局，与同样在追查失时账本的[[沈砚]]正面撞上。',
      beats: ['两人在档案架间短暂交锋', '沈砚认出林深的怀表与兄长遗物同源', '达成秘密情报互换协议'],
      notes: '双主角正式汇合，确立“下城匠人 × 上城书记官”的搭档化学反应。',
      actId: 'act-2',
      trackId: 'track-bond',
      order: 0,
      timeLabel: '雾夜 · 旧档局',
      status: 'locked',
      tension: 6,
      characterIds: ['char-linshen', 'char-shenyan', 'char-baixi'],
      worldIds: ['world-council'],
      tags: ['搭档确立', '上城潜入'],
      stateChanges: [
        { id: 'sc-4', characterId: 'char-shenyan', category: '立场', detail: '由怀疑转与林深秘密结盟，共享旧档局通行权限' },
      ],
      position: { x: 460, y: 270 },
    },
    {
      id: 'plot-4',
      title: '抽时阀的残酷账本',
      summary: '沈砚破译十年校时密账，证实[[钟楼议会]]并非无法阻止时差，而是刻意将上城损耗转嫁给[[雾港下城区]]。',
      beats: ['账本显示每次大潮恰好抽取下城三万小时寿命', '顾怀章亲笔签署了历次放行令', '林深情绪爆发，决定在大满潮前公之于众'],
      notes: '中点反转：从自然灾变转为人为制度性掠夺。',
      actId: 'act-2',
      trackId: 'track-main',
      order: 0,
      timeLabel: '阴昼 · 密档室',
      status: 'draft',
      tension: 8,
      characterIds: ['char-linshen', 'char-shenyan', 'char-gu'],
      worldIds: ['world-rule-tide', 'world-council'],
      tags: ['中点反转', '真相揭露'],
      stateChanges: [
        { id: 'sc-5', characterId: 'char-linshen', category: '已知秘密', detail: '彻底掌握“抽时阀”掠夺下城寿命的铁证' },
        { id: 'sc-6', characterId: 'char-shenyan', category: '已知秘密', detail: '确认兄长失踪与顾怀章签署的校时密账直接相关' },
      ],
      position: { x: 460, y: 40 },
    },
    {
      id: 'plot-5',
      title: '静音钟室的真实遗言',
      summary: '大满潮前夜，林深与沈砚潜入静音钟室，找到钟老留下的原始记录，揭开五十年前大退潮的真正起因。',
      beats: ['双面怀表解锁真空密室', '发现钟老并非被害，而是自愿封存了危险的共振核心', '顾怀章带卫队堵住出口，当场摊牌'],
      notes: '剧情分支点！从此处开始，不同分支对结局走向做出完全不同的抉择。',
      actId: 'act-3',
      trackId: 'track-secret',
      order: 0,
      timeLabel: '潮前夜 · 静音钟室',
      status: 'draft',
      tension: 9,
      characterIds: ['char-linshen', 'char-shenyan', 'char-gu', 'char-zhonglao'],
      worldIds: ['world-silence-room', 'world-watch'],
      tags: ['分水岭', '高潮对峙'],
      position: { x: 830, y: 180 },
    },
  ],
  plotEdges: [
    { id: 'edge-1', sourceId: 'plot-1', targetId: 'plot-2', color: '#2B4C7E', label: '停摆触发怀表倒转' },
    { id: 'edge-2', sourceId: 'plot-1', targetId: 'plot-3', color: '#2B4C7E', label: '追查铜牌线索' },
    { id: 'edge-3', sourceId: 'plot-3', targetId: 'plot-4', color: '#436E5A', label: '联合破译密账' },
    { id: 'edge-4', sourceId: 'plot-2', targetId: 'plot-5', color: '#A87124', dashed: true, label: '图纸开启密室' },
    { id: 'edge-5', sourceId: 'plot-4', targetId: 'plot-5', color: '#B84333', label: '逼近最终摊牌' },
  ],
  canvasFrames: [
    { id: 'frame-1', title: '第一卷 · 停摆异象与怀表线索', x: 52, y: 58, width: 320, height: 486, color: '#2B4C7E' },
    { id: 'frame-2', title: '第二卷 · 上城密档与结盟', x: 432, y: -12, width: 320, height: 472, color: '#436E5A' },
  ],
  foreshadowings: [
    {
      id: 'fore-1',
      title: '双面怀表的倒转秘密与静音钟室密码',
      summary: '钟老留下的双面青铜怀表平时只走一面，主钟停摆瞬间另一面却逆向跳动，内壁刻着静音钟室的声学密码。',
      status: 'open',
      color: '#A87124',
      authorNote: '这条核心道具线要在第三卷静音钟室彻底收网。',
      milestones: [
        { id: 'fm-1', sceneId: 'plot-2', kind: 'plant', note: '林深拆解怀表首次发现倒转指针与微缩图纸' },
        { id: 'fm-2', sceneId: 'plot-3', kind: 'hint', note: '沈砚认出怀表工艺与失踪兄长遗物出自同一批初代钟表匠' },
        { id: 'fm-3', sceneId: 'plot-5', kind: 'payoff', note: '用双面怀表声纹正式解锁静音钟室大门' },
      ],
    },
    {
      id: 'fore-2',
      title: '死者手中的议会铜牌编号',
      summary: '开篇老人离世时紧握的内部铜牌，背后刻着一个被抹去的旧历编号。',
      status: 'open',
      color: '#B84333',
      authorNote: '记得在后半段填坑！目前只在第二卷对上了账本，但编号主人的真实身份还没交代清楚。',
      milestones: [
        { id: 'fm-4', sceneId: 'plot-1', kind: 'plant', note: '锈锚广场死者手中出现带残缺编号的议会铜牌' },
        { id: 'fm-5', sceneId: 'plot-4', kind: 'hint', note: '账本里出现同编号的签收记录，指向十年前一次秘密放行' },
      ],
    },
    {
      id: 'fore-3',
      title: '白汐私藏的雾海旧海图',
      summary: '白汐走私艇暗格里有一张标注着“雾港外海无潮区”的残破海图。',
      status: 'open',
      color: '#2B4C7E',
      authorNote: '如果走反叛线就用这张海图开启外海续篇；走主线的话记得收一笔交代来源。',
      milestones: [
        { id: 'fm-6', sceneId: 'plot-3', kind: 'plant', note: '白汐带林深走暗道时无意露出海图一角' },
      ],
    },
  ],
  chapters: [
    {
      id: 'chap-1',
      title: '第一章 · 停摆三秒',
      order: 0,
      sceneIds: ['plot-1', 'plot-2'],
      status: 'locked',
      notes: '开篇两个场景连着写，先炸出异象再切回修表铺拆怀表埋钩子。',
      targetWords: 3000,
      draft:
        '霜月朔夜的大潮比往年更沉。修表铺窗外的盐雾裹着铁锈味压下来，[[林深]]正把一枚生锈的擒纵轮浸入煤油，耳膜忽然捕捉到一声极不寻常的哑响。\n\n海潮主钟停了。\n\n不是齿轮卡死的尖啸，而是像一只巨兽在雾港上空屏住了呼吸。铺子里挂满四壁的七十二只旧钟齐刷刷倒跳半格，桌角那枚[[钟老]]留下的[[双面青铜怀表]]，背面从未动过的青铜细针猛地逆转了一圈。\n\n三秒后，门被撞开，浑身湿透的[[白汐]]脸色发白：“林深，锈锚广场出事了——老船工在钟停的那三秒里，头发全白了。”',
    },
    {
      id: 'chap-2',
      title: '第二章 · 旧档局交易',
      order: 1,
      sceneIds: ['plot-3', 'plot-4'],
      status: 'draft',
      notes: '双主角碰面与账本揭秘合在一大章里，节奏紧凑。',
    },
    {
      id: 'chap-3',
      title: '第三章 · 静音钟室',
      order: 2,
      sceneIds: ['plot-5'],
      status: 'draft',
      notes: '信息量很大，一个长场景单独成章，章末卡在顾怀章堵门。',
    },
  ],
};

// Branch 1: main (救赎主线 · 共振平衡)
export function buildMainBranchData(): NovelData {
  const d = clone(DEMO_BASE_NOVEL);
  d.meta.updatedAt = '2026-12-24T10:15:00.000Z';
  d.characters = d.characters.map((c) => {
    if (c.id === 'char-linshen') return { ...c, fateInBranch: '成功加装逆摆减压阀，留在雾港建立公开校时工会。' };
    if (c.id === 'char-shenyan') return { ...c, fateInBranch: '在全城听证会公开账本，成为新议会过渡执政官。' };
    if (c.id === 'char-gu') return { ...c, fateInBranch: '面对无损平衡方案哑口无言，主动交出权杖接受放逐。' };
    if (c.id === 'char-baixi') return { ...c, fateInBranch: '驾驶蒸汽艇疏散低洼街区，决定留下经营正规海运。' };
    return c;
  });
  d.plotCards.push(
    {
      id: 'plot-6-main',
      title: '逆摆共鸣 · 破晓调频',
      summary: '林深利用钟老遗留的逆摆图纸，在大满潮峰值将怀表嵌入主钟擒纵轮，以双频共振分摊时间债，彻底废弃抽时阀。',
      beats: ['沈砚广播公开账本，上城卫兵放下武器', '林深顶着时间乱流手工校准最后一颗铜齿', '顾怀章在最后三秒伸手稳住了失控的钟摆'],
      notes: '温暖而有力量的高潮：理念对决以新一代提出更优解而胜出。',
      actId: 'act-3',
      trackId: 'track-main',
      order: 1,
      timeLabel: '大满潮 · 主钟塔顶',
      status: 'locked',
      tension: 10,
      characterIds: ['char-linshen', 'char-shenyan', 'char-gu'],
      worldIds: ['world-watch', 'world-rule-tide'],
      tags: ['终局高潮', '救赎线'],
      position: { x: 1180, y: 100 },
    },
    {
      id: 'plot-7-main',
      title: '潮落之后的新钟声',
      summary: '雾港迎来五十年来首次平等的清晨，上下城区界门敞开，林深修好了锈锚广场停摆多年的老挂钟。',
      beats: ['顾怀章乘独舟离开雾港，留下一句“望你们守得住温柔”', '下城孩子们第一次听见不再令人耳鸣的钟声', '林深与沈砚约定共同绘制新的航海时历'],
      notes: '收束余韵悠长，人物各自有了落点。',
      actId: 'act-4',
      trackId: 'track-bond',
      order: 0,
      timeLabel: '破晓 · 锈锚广场',
      status: 'draft',
      tension: 4,
      characterIds: ['char-linshen', 'char-shenyan', 'char-baixi', 'char-gu'],
      worldIds: ['world-lowtown'],
      tags: ['大结局', '余韵'],
      position: { x: 1520, y: 190 },
    }
  );
  d.plotEdges.push(
    { id: 'edge-6-main', sourceId: 'plot-5', targetId: 'plot-6-main', color: '#436E5A', label: '启动逆摆方案' },
    { id: 'edge-7-main', sourceId: 'plot-6-main', targetId: 'plot-7-main', color: '#2B4C7E', label: '迎来平等清晨' }
  );
  d.chapters = [
    ...(d.chapters ?? []),
    {
      id: 'chap-4-main',
      title: '第四章 · 破晓新钟声',
      order: 3,
      sceneIds: ['plot-6-main', 'plot-7-main'],
      status: 'draft',
      notes: '主钟调频高潮接黎明收尾。',
    },
  ];
  d.foreshadowings = (d.foreshadowings ?? []).map((f) =>
    f.id === 'fore-1' ? { ...f, status: 'resolved' } : f
  );
  return d;
}

// Branch 2: alt/dark-clockwork (暗黑宿命 · 时间闭环悲剧)
export function buildDarkBranchData(): NovelData {
  const d = clone(DEMO_BASE_NOVEL);
  d.meta.updatedAt = '2026-12-25T21:40:00.000Z';
  d.characters = d.characters.map((c) => {
    if (c.id === 'char-linshen') {
      return {
        ...c,
        fateInBranch: '自愿步入静音钟室成为新任“活体钟摆”，永远停留在二十六岁，与沈砚隔着时间玻璃相望。',
        arc: '从反抗宿命到以自我牺牲承接全城的时间重担，完成悲壮的闭环。',
      };
    }
    if (c.id === 'char-shenyan') {
      return {
        ...c,
        fateInBranch: '成为雾港新任议长，却每年独自到静音钟室外放下一朵白花，直到垂垂老矣。',
      };
    }
    if (c.id === 'char-gu') {
      return {
        ...c,
        fateInBranch: '为替林深争取调频时间，燃尽自己最后三十年寿元化作时间锚点而死。',
      };
    }
    if (c.id === 'char-zhonglao') {
      return {
        ...c,
        fateInBranch: '揭示真相：钟老正是上一个循环里衰老逃出的“未来的林深”。',
      };
    }
    return c;
  });
  d.relations = d.relations.map((r) =>
    r.id === 'rel-1'
      ? { ...r, label: '永隔时差的挚爱', color: '#A34A7A', description: '明知再也无法同行，仍替彼此守住雾港的明天。' }
      : r
  );
  d.worldEntries.push({
    id: 'world-anchor-cost',
    title: '活体锚点禁忌',
    category: '世界规则',
    summary: '无损平衡并不存在——若不抽取下城时间，就必须由一名“听时者”永久留在静音钟室承担全部时差。',
    details: '这是初代钟表匠封锁的终极真相，也是钟老宁愿失踪也不愿让林深知道的残酷代价。',
    attributes: [{ key: '宿命代价', value: '意识清醒但肉身永恒孤立于时间之外' }],
    tags: ['暗黑设定', '悲剧核心'],
  });
  d.plotCards.push(
    {
      id: 'plot-6-dark',
      title: '钟老的真相：镜像循环',
      summary: '林深在静音钟室的铜镜前骇然发现，钟老留下的笔迹与自己分毫不差——原来“无损平衡”必须以活体听时者为代价。',
      beats: ['静音钟室日志揭示“活体锚点”法则', '顾怀章坦言自己三十年来一直不敢走入密室，只敢偷取下城时间', '大满潮失控，顾怀章舍身挡下第一波时间裂隙'],
      notes: '强宿命感反转，将个人悬疑推向古典悲剧高度。',
      actId: 'act-3',
      trackId: 'track-secret',
      order: 1,
      timeLabel: '镜像夜 · 静音钟室',
      status: 'draft',
      tension: 10,
      characterIds: ['char-linshen', 'char-gu', 'char-zhonglao'],
      worldIds: ['world-silence-room', 'world-anchor-cost'],
      tags: ['暗黑反转', '宿命闭环'],
      position: { x: 1080, y: 310 },
    },
    {
      id: 'plot-7-dark',
      title: '玻璃墙外的四十年',
      summary: '林深反锁静音钟室承接全城时差。下城区得救了，但沈砚只能在玻璃外看着他永远停在二十六岁，自己则一步步白发苍苍。',
      beats: ['林深隔着厚重真空玻璃向沈砚微笑告别', '蒙太奇展现四十年潮起潮落与雾港繁荣', '年迈的沈砚将双面怀表交给下一位路过的孤儿'],
      notes: '后劲极强的意难平悲剧收尾，情绪浓度爆表。',
      actId: 'act-4',
      trackId: 'track-bond',
      order: 0,
      timeLabel: '四十年间 · 雾港',
      status: 'idea',
      tension: 8,
      characterIds: ['char-linshen', 'char-shenyan'],
      worldIds: ['world-silence-room', 'world-watch'],
      tags: ['意难平', '悲剧结局'],
      position: { x: 1380, y: 310 },
    }
  );
  d.plotEdges.push(
    { id: 'edge-6-dark', sourceId: 'plot-5', targetId: 'plot-6-dark', color: '#A87124', dashed: true, label: '揭开活体锚点禁忌' },
    { id: 'edge-7-dark', sourceId: 'plot-6-dark', targetId: 'plot-7-dark', color: '#B84333', label: '以身承接时差' }
  );
  d.chapters = [
    ...(d.chapters ?? []),
    {
      id: 'chap-4-dark',
      title: '第四章 · 玻璃墙外',
      order: 3,
      sceneIds: ['plot-6-dark', 'plot-7-dark'],
      status: 'idea',
      notes: '先揭开镜像循环真相，再接四十年时间蒙太奇收束。',
    },
  ];
  return d;
}

// Branch 3: alt/rebellion (群像反叛 · 毁钟纪元)
export function buildRebellionBranchData(): NovelData {
  const d = clone(DEMO_BASE_NOVEL);
  d.meta.updatedAt = '2026-12-26T16:00:00.000Z';
  d.characters = d.characters.map((c) => {
    if (c.id === 'char-baixi') {
      return {
        ...c,
        role: '双主角',
        fateInBranch: '点燃下城工匠起义信号弹，成为“无钟雾港”的新生航海联盟领袖。',
      };
    }
    if (c.id === 'char-linshen') {
      return {
        ...c,
        fateInBranch: '亲手拆毁主钟后，与沈砚分道扬镳，踏上寻找大陆真正时间源头的远航。',
      };
    }
    if (c.id === 'char-gu') {
      return {
        ...c,
        fateInBranch: '随崩塌的穹顶钟楼一同沉入深海。',
      };
    }
    return c;
  });
  d.plotCards.push(
    {
      id: 'plot-6-reb',
      title: '锈锚起义与崩塌穹顶',
      summary: '白汐联合下城造船工发动突袭，林深在最后关头决定不再修补剥削机器，亲手引爆主钟核心。',
      beats: ['下城千艘蒸汽艇同时鸣笛包围钟楼', '林深与沈砚因“改良还是毁灭”产生剧烈争执', '主钟在漫天金色齿轮雨中轰然倒塌'],
      notes: '极具视觉冲击力与群像史诗感，但为第二部埋下更大混乱隐患。',
      actId: 'act-3',
      trackId: 'track-main',
      order: 1,
      timeLabel: '钟陨之夜 · 穹顶钟塔',
      status: 'idea',
      tension: 10,
      characterIds: ['char-linshen', 'char-baixi', 'char-shenyan', 'char-gu'],
      worldIds: ['world-council', 'world-lowtown'],
      tags: ['群像起义', '大场面'],
      position: { x: 1080, y: 120 },
    },
    {
      id: 'plot-7-reb',
      title: '无钟时代的远航',
      summary: '失去主钟后雾港分裂为不同流速的潮汐群岛，主角团各奔前程，开启更宏大的“外海纪元”续篇。',
      beats: ['雾港进入狂野而自由的无钟时代', '沈砚留守重建秩序，林深与白汐扬帆冲破浓雾壁垒'],
      notes: '最适合作为三部曲第一卷的开放式结局。',
      actId: 'act-4',
      trackId: 'track-main',
      order: 0,
      timeLabel: '启航日 · 雾港外海',
      status: 'idea',
      tension: 7,
      characterIds: ['char-linshen', 'char-baixi', 'char-shenyan'],
      worldIds: ['world-rule-tide'],
      tags: ['开放结局', '续篇钩子'],
      position: { x: 1380, y: 120 },
    }
  );
  d.plotEdges.push(
    { id: 'edge-6-reb', sourceId: 'plot-5', targetId: 'plot-6-reb', color: '#B84333', label: '拒绝改良，选择毁钟' },
    { id: 'edge-7-reb', sourceId: 'plot-6-reb', targetId: 'plot-7-reb', color: '#2B4C7E', label: '开启外海续篇' }
  );
  d.chapters = [
    ...(d.chapters ?? []),
    {
      id: 'chap-4-reb',
      title: '第四章 · 毁钟远航',
      order: 3,
      sceneIds: ['plot-6-reb', 'plot-7-reb'],
      status: 'idea',
      notes: '起义大场面直奔无钟时代启航。',
    },
  ];
  return d;
}

export const DEMO_EVALUATIONS: EvaluationMap = {
  main: {
    branchName: 'main',
    tagline: '破晓调频线 · 用更精巧的解法打破旧秩序',
    authorNote:
      '这一版写起来最顺手，从第一卷埋的双面怀表到第三卷逆摆共鸣，整个悬疑链条能稳稳收住。顾怀章最后伸手稳住钟摆再自我放逐，是我很喜欢的一笔。\n\n唯一有点犹豫的地方是结局偏温和，写完觉得少了一点让人半夜睡不着的后劲；另外“逆摆共鸣”的物理细节得再查点资料，别写得太像强行圆回来。',
    updatedAt: '2026-12-26T10:00:00.000Z',
  },
  'alt/dark-clockwork': {
    branchName: 'alt/dark-clockwork',
    tagline: '时间闭环线 · 玻璃墙外的四十年',
    authorNote:
      '半夜突发奇想分出来的悲剧线，写大纲的时候自己都有点上头。“钟老其实是上一个循环里逃出来的林深”这个反转一出来，前面所有不起眼的小细节全活了。\n\n但说实话这版太刀了，林深永远停在二十六岁看着沈砚变老，写到后面怕把读者和我自己都创飞；而且时间闭环很容易出逻辑漏洞，真选这条线的话得把每一处时间刻度反复核对。',
    updatedAt: '2026-12-26T12:00:00.000Z',
  },
  'alt/rebellion': {
    branchName: 'alt/rebellion',
    tagline: '锈锚起义线 · 砸碎主钟开启外海篇',
    authorNote:
      '想试试把白汐和下城工匠的群像推到台前，直接炸钟的大场面写起来肯定特别燃。如果这部书打算扩成三部曲，这条线正好自然接上“无钟时代”的航海续篇。\n\n缺点是前面铺垫的钟老身世和怀表秘密有点顾不上了，而且林深和沈砚突然闹掰目前还太生硬，真要走这条线得回第二卷多埋几次观念冲突。',
    updatedAt: '2026-12-26T15:00:00.000Z',
  },
};

export function createBlankNovel(title = '未命名长篇'): NovelData {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    meta: {
      id: `novel-${Date.now()}`,
      title,
      subtitle: '',
      author: '',
      genre: '',
      logline: '',
      createdAt: now,
      updatedAt: now,
    },
    axisLabels: {
      columnLabel: '卷',
      rowLabel: '线索',
    },
    acts: [
      { id: 'act-1', name: '第一卷', timeframe: '', order: 0, description: '' },
      { id: 'act-2', name: '第二卷', timeframe: '', order: 1, description: '' },
    ],
    tracks: [
      { id: 'track-main', name: '主线', color: '#2B4C7E', order: 0, description: '' },
      { id: 'track-sub', name: '暗线 / 支线', color: '#C04A3A', order: 1, description: '' },
    ],
    plotCards: [],
    plotEdges: [],
    chapters: [],
    characters: [],
    relations: [],
    worldEntries: [],
  };
}
