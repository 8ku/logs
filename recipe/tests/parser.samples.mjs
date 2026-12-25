import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { parseRecipeText } = require('../src/parser.js');

const sampleA = `食材（约 2 人份）

• 苦瓜 1 根（约 160–250g，偏翠绿偏白、纹路清晰的口感更脆嫩）
• 鸡蛋 2–4 个
• 调味：盐、糖少许、白胡椒粉少许、香油/麻油几滴；喜欢香味可加蒜末、葱花或少量米酒/料酒

做法步骤

1. 处理苦瓜：剖开去籽，尽量刮净白瓤后切薄片。加少许盐抓匀静置几分钟出水，能减轻苦味。
2. 焯水与控干：沸水加一点点盐和油，下苦瓜焯烫约 1–2 分钟捞起，过冷水或冰水保持脆绿，再挤干水分（水分太多会让蛋液变水、难成型）。
3. 打蛋液：鸡蛋打散，加少许盐、白胡椒粉和几滴香油拌匀（想更嫩可加一丢丢清水）。
4. 炒制合炒（二选一）：
\t• 分开炒更稳妥：热油炒香蒜末/葱花，下苦瓜大火翻炒断生；另起锅或推到一边倒入蛋液，凝固大半后合炒调味，出锅前淋香油。
\t• 煎饼式：苦瓜先干炒去多余水汽备用；锅中放油倒蛋液，微凝时铺上苦瓜，中小火煎定型后翻面熟透即可。`;

const sampleB = `苦瓜是百搭的好食材，那么如何在保证苦瓜不苦情况下又能炒出嫩滑的鸡蛋呢？
用料
苦瓜 一根（300克）
鸡蛋 3粒
苦瓜炒蛋的做法步骤
步骤 1
苦瓜纵面切成2半，用勺子将中间的瓤去掉，然后将紧缚在苦瓜内层的白色膜也尽量刮除干净（这个是带给你苦感的东西）

步骤 2
切成薄片，用适量盐搓片刻，看见苦瓜稍微变软即可

步骤 3
烧开水，放点盐和色拉油，将苦瓜片放入焯烫变色即可捞起浸入冰水中降温

步骤 4
鸡蛋加少许盐和一勺清水打散

步骤 5
烧热锅，冷油倒入鸡蛋液，用筷子快速拨散至凝固即可盛出

步骤 6
利用底油（也可以再加少许油），倒入苦瓜翻炒片刻

步骤 7
最后将鸡蛋倒入，根据自己口味放点盐就可以了

苦瓜炒蛋的小贴士/注意事项：
1、苦瓜用盐搓后再焯烫，不但能帮助去些苦味，还能保持本色的清香
2、放点盐和油，过冰水可以保持苦瓜焯烫后的青绿感
3、鸡蛋加点水，热锅冷油滑炒都是为了让鸡蛋炒出来的口感嫩滑些`;

const sampleC = `## 蚂蚁上树
1. 备料
\t1. 蒜末，姜末，红泡椒15g切碎，小葱切葱花，芹菜切段
2. 过程
\t1. 热油，加一点青花椒
\t2. 加肉末，中小火炒40s
\t3. 加姜蒜、泡椒末，加豆瓣酱3g，小火炒香出红油
\t4. 下粉条，翻炒30s
\t5. 加生抽2g,老抽2g,一点盐，味精1g,一点白糖
\t6. 加葱花和芹菜
\t7. 再加一点点油翻炒后出锅`;

const a = parseRecipeText(sampleA, { name: '苦瓜炒蛋' });
const b = parseRecipeText(sampleB);
const c = parseRecipeText(sampleC);
console.log('=== A ===');
console.log(JSON.stringify(a, null, 2));
console.log('=== B ===');
console.log(JSON.stringify(b, null, 2));
console.log('=== C ===');
console.log(JSON.stringify(c, null, 2));

let failures = 0;
function check(cond, msg) { if (!cond) { failures++; console.error('FAIL:', msg); } }
check(a.ok, 'A ok');
check(a.format === 'sectioned', 'A format sectioned');
check(a.servings === '约 2 人份', 'A servings');
check(a.ingredients.length === 3, 'A 3 ingredients');
check(a.steps.length === 4, 'A 4 steps');
check(a.steps[3].substeps.length === 2, 'A step 4 has 2 substeps');
check(a.steps[3].text.includes('炒制合炒'), 'A step 4 text');
check(b.ok, 'B ok');
check(b.format === 'numbered', 'B format numbered');
check(b.name === '苦瓜炒蛋', 'B name');
check(b.description.includes('百搭'), 'B description');
check(b.ingredients.length === 2 && b.ingredients[0].name === '苦瓜' && b.ingredients[1].amount === '3粒', 'B ingredients');
check(b.steps.length === 7, 'B 7 steps');
check(b.tips.length === 3, 'B 3 tips');
check(c.ok, 'C ok');
check(c.format === 'outline', 'C format outline');
check(c.formatLabel === 'Grouped steps', 'C formatLabel outline');
check(c.name === '蚂蚁上树' && c.nameDetected, 'C name from markdown heading');
check(c.description === '', 'C description empty');
check(c.ingredients.length === 0, 'C no ingredients section');
check(c.steps.length === 2, 'C 2 top-level steps');
check(c.steps[0].text === '备料' && c.steps[0].substeps.length === 1, 'C 备料 step has 1 substep');
check(c.steps[0].substeps[0].includes('红泡椒15g切碎'), 'C 备料 substep text');
check(c.steps[1].text === '过程' && c.steps[1].substeps.length === 7, 'C 过程 step has 7 substeps');
check(c.steps[1].substeps[0] === '热油，加一点青花椒', 'C first cooking substep');
check(c.steps[1].substeps[6] === '再加一点点油翻炒后出锅', 'C last cooking substep');
check(c.warnings.some(w => w.includes('No ingredients detected')), 'C warns missing ingredients');
console.log(failures ? `\n${failures} FAILURES` : '\nAll parser checks passed.');
process.exit(failures ? 1 : 0);
