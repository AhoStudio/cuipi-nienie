'use strict';

function createToyCatalog() {
  return {
    tomato: {
      name: '小番茄', label: '袋装小番茄', background: '#DCEBE0', resetLabel: '换一颗',
      help: '它装在袋子里侧躺在桌上，你从上往下看。按住不放：先整颗压扁，再压就压破、爆汁；压扁了就是扁的，不会弹回来。画面只在你的浏览器里处理，不会上传。',
      bag: true, camTilt: -6,
      shape: shapeTomato,
      draw: drawTomato,
      shell: { rough: 0.32, coat: 0.9, coatRough: 0.15, edge: [0.97,0.72,0.64], edgeAmt: 0.3, speck: 0.08 },
      core: '#EE9C8A', coreSheen: '#FFD6CC', chip: ['#D8372D','#F07A55'], crumb: ['#E8553E','#FAD0C0'],
      juice: { word: '爆汁', color: '#CF2A1A', core: '#D93A2A', size: [0.018,0.042], drip: [0.25,0.6] }
    },
    chocolate: {
      name: '开心果脆巧', background: '#F2E6D5', resetLabel: '换一板',
      help: '把拇指对准一格，慢慢握紧。巧克力薄壳裂开后，能看见浅绿色的开心果夹心和金色酥丝。摄像头画面只在你的浏览器里处理。',
      mold: makeChocolateMold(), displayScale: 0.75, pressDepth: 0.27, flex: 0.075, hardness: 0.48, coreSpeck: 0.045,
      draw: drawChocolate,
      shell: { thickness: 0.024, rough: 0.43, coat: 0.28, coatRough: 0.30, sheen: 0.025, edge: [0.28,0.12,0.06], edgeAmt: 0.45, speck: 0.003, grain: 0.5 },
      core: '#97AE51', coreSheen: '#D2DE90', pistachio: true, chip: ['#502818','#74442D'], crumb: ['#643921','#986449']
    },
    apple: {
      name: '红苹果切片', background: '#C7D0B8', displayScale: 0.75, resetLabel: '重新叠放', stretchable: true,
      help: '选好片数，把拇指移到切面上再握紧。画面只在你的浏览器里处理。'
    },
    egg: {
      name: '爆浆鸡蛋', background: '#E8DCEE', resetLabel: '换一颗',
      help: '整颗鸡蛋都裹着浅黄薄蜡。把拇指停在蛋白上可以压裂蜡壳，按住中间能挤出蛋黄。'
    },
    seal: {
      ...sealCandy, background: '#D3E8EE', resetLabel: '换一颗',
      help: '隔着糖纸从上往下按。薄蜡壳裂开后，可以接着揉里面的奶糖色黏土。'
    },
    osmanthus: {
      name: '桂花酿', background: '#DADDEE', resetLabel: '换一袋', dragThumb: true,
      help: '拇指对准圆子握紧，把壳捏碎。保持握紧，左右挪动就能把袋里的黏土推到一起。'
    }
  };
}
