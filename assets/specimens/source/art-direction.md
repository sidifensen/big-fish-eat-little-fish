# 深蓝共游 · 鱼类原画

开局角色与海域鱼群采用同一套海洋博物插画。角色靠体色、背鳍与尾形区分，危险程度由游戏根据当前玩家的捕食能力标示。整条鱼采用水平侧影，朝向右侧，游动时可以镜像翻转。

## 统一提示词

> A collectible marine field-guide specimen illustrated for a side-scrolling underwater game. Pure orthographic lateral view, snout pointing RIGHT, tail at LEFT. Calm horizontal swimming pose, whole fish visible. Broad, compact, believable fish body, modest fins, overall silhouette about 2:1 width to height. Early natural-history plate painted in opaque mineral gouache with delicate dark-umber copperplate linework: sculpted graphic patches of pigment, selective engraved fin rays and scales, pale painted edges, softly warm ivory belly, one realistic small eye, distinctly hand-painted. Upper-left daylight, rich deep-sea color and excellent readability on a dark petrol sea. Hard opaque silhouette and clearly separated fins. No illustrated environment, type, numbering, labels, framing, shadows, bubbles, glow or floor. Place on a completely uniform solid fluorescent magenta #FF00FF chroma-key field. The subject contains no magenta or pink-purple highlights matching the background.

## 物种提示词

| 编号 | 开局角色 | 物种与识别特征 |
| --- | --- | --- |
| 01 | 朱红狮子鱼 | Scarlet lionfish, vermilion and ivory zebra bars, black ink edging, elegant fan-shaped pectoral fin and a crown of compact dorsal spines. |
| 02 | 橘带小丑鱼 | Tangerine clownfish with three broad ivory saddle bands edged in dark sepia and a rounded tail. |
| 03 | 靛蓝刺尾鱼 | Royal indigo blue tang, ink-blue palette-shaped marking and saffron tail. |
| 04 | 柠黄蝶鱼 | Lemon butterflyfish, black diagonal eye stripe, small indigo rear eyespot, short snout. |
| 05 | 青瓷隆头鱼 | Celadon teal wrasse, curved copper cheek lines, leaf-shaped tail and low dorsal crest. |
| 06 | 金线天竺鲷 | Rust and ochre cardinalfish, parallel gold longitudinal stripes, divided dorsal fins. |
| 07 | 紫背拟雀鲷 | Aubergine and indigo dottyback, honey-yellow lower flank and compact tail. |
| 08 | 黑鞍马面鲀 | Pale sand filefish, two charcoal saddles, visible dorsal trigger and vermilion tail base. |
| 09 | 铜斑石斑鱼 | Burnished copper grouper, ivory flecks and dark rosettes, broad russet fins. |
| 10 | 银翼鲹 | Pearlescent silver trevally, steel-blue back, crescent tail and muted golden fins. |

| 等级 | 野生鱼 | 物种与识别特征 |
| --- | --- | --- |
| 01 | 银纹沙丁 | Silver sardine, pearl flank and single cobalt lateral line. |
| 02 | 蓝眼雀鲷 | Powder-blue damselfish with a dark cobalt eye rim and short navy tail. |
| 03 | 金尾拟花鮨 | Apricot anthias with golden fan tail and a cinnamon dorsal. |
| 04 | 珊瑚天竺鲷 | Coral-red cardinalfish with two dark vertical bands and paired dorsal fins. |
| 05 | 斑带石鲈 | Buttercream sweetlips with alternating ochre and dark diagonal bands. |
| 06 | 赤鳍羊鱼 | Vermilion-finned goatfish, warm silver flank and two short chin barbels. |
| 07 | 薄荷鹦嘴鱼 | Mint parrotfish, teal scalloped scales and a short curved beak. |
| 08 | 黄带笛鲷 | Saffron-striped snapper with rusty fins and horizontal gold stripes. |
| 09 | 墨纹刺尾鱼 | Petrol surgeonfish with ivory-and-black vertical striping and ochre tail blade. |
| 10 | 青点石斑鱼 | Olive grouper speckled in jade blue, blunt snout and rounded tail. |
| 11 | 红鳍金枪鱼 | Compact steel-blue tuna with brick-red finlets and a broad forked tail. |
| 12 | 赭背石首鱼 | Deep-bodied ochre-backed drum with copper scales and a raised dark dorsal. |
| 13 | 斑点扳机鱼 | Ink-black spotted triggerfish, bold cream circles on the belly and yellow fins. |
| 14 | 铜纹岩鱼 | Copper rockfish with rust-and-cream mottling and sharp dorsal spines. |
| 15 | 蓝肩牛鲹 | Cobalt-shouldered giant trevally, silver cheeks, muscular forehead, indigo forked tail. |
| 16 | 赤斑珊瑚鳟 | Deep brick-red coral trout, cyan flecks and strong jaw. |
| 17 | 灰背礁鲨 | Stout slate grey reef shark, clean cream belly, short rounded snout, black fin edges. |
| 18 | 夜纹虎鲨 | Compact tiger shark, dark teal back, visible graphite tiger bars and buff underside. |
| 19 | 金眸龙趸 | Bulky giant grouper, dark umber skin, gold eye and irregular cream-gold marbling. |
| 20 | 深蓝巨齿鲨 | Powerful stocky deep-indigo prehistoric great shark with a short head, weathered flank, pale triangular teeth and ivory belly. |

运行素材命名为 `starter-01.webp` 至 `starter-10.webp`、`wild-01.webp` 至 `wild-20.webp`。插画上的鱼占画幅的比例接近，实际体长由游戏等级表决定。

## 母图与导出

每次生图仅画一种鱼：将统一风格与对应物种描述组合，整鱼向右，保留鳍尖和尾部，透明或纯洋红背景，无装饰、阴影或编号。开局和野生鱼采用同一套博物插画语言；身体大小在游戏内设定，不靠生成时缩小鱼身。`singles/` 存放各次生成的原始 PNG。

安装 Python、Pillow、NumPy 和 OpenCV 后，从项目根目录运行 `python assets/specimens/source/export_singles.py`。导出器清除背景、按实画范围裁边，不放大像素；只有长高比超过 2.65 的鱼会略收短。导出内容包括游戏 WebP、独立原图的散列与尺寸清单，以及仅供审阅的 `qa/specimens-contact.webp`。
